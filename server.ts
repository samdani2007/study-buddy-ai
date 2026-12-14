import 'dotenv/config';
import http from 'http';
import express from 'express';
import type { Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';
import { GoogleGenAI, Modality, ThinkingLevel, Type } from '@google/genai';
import type { Content, Part } from '@google/genai';
import { requireAuth } from './src/middleware/auth.ts';
import type { AuthenticatedRequest } from './src/middleware/auth.ts';
import {
  createUserEvaluation,
  createUserStudySpot,
  deleteUserStudySpot,
  listUserEvaluations,
  listUserStudySpots,
  mapPgError,
} from './src/db/queries.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const FAST_MODEL = 'gemini-3.5-flash-lite';
const SMART_MODEL = 'gemini-4-hydrogen';
const TRANSCRIBE_MODEL = 'gemini-3.5-transcribe';
const EMBEDDING_MODEL = 'gemini-embedding-2';
const DECISION_MODEL = 'gemini-decision-1';
const LIVE_VOICE_MODEL = 'gemini-4-live';
const LIVE_TRANSLATE_MODEL = 'gemini-4-live-translate';
const LIVE_TRANSCRIBE_MODEL = 'gemini-3.5-transcribe-live';

let cachedAiClient: GoogleGenAI | null = null;
let cachedV1BetaClient: GoogleGenAI | null = null;
let cachedApiKey: string | undefined;

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Please check your Settings > Secrets panel.');
  }
  if (!cachedAiClient || cachedApiKey !== apiKey) {
    cachedApiKey = apiKey;
    cachedAiClient = new GoogleGenAI({
      apiKey,
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
    cachedV1BetaClient = new GoogleGenAI({
      apiKey,
      apiVersion: 'v1beta',
      httpOptions: {
        headers: {
          'User-Agent': 'aistudio-build',
        },
      },
    });
  }
  return cachedAiClient;
}

function getV1BetaClient(): GoogleGenAI {
  getAiClient();
  return cachedV1BetaClient!;
}

function resolveModelConfig(
  speedMode: string | undefined,
  hasBinaryAttachment: boolean,
  grounding: string | undefined
) {
  const useSmart =
    speedMode === 'balanced' ||
    hasBinaryAttachment ||
    grounding === 'search' ||
    grounding === 'maps';

  if (useSmart) {
    return {
      model: SMART_MODEL,
      thinkingConfig: { thinkingLevel: ThinkingLevel.LOW },
    };
  }
  return {
    model: FAST_MODEL,
    thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
  };
}

function buildStudySystemInstruction(
  explanationStyle: string,
  materialContext?: { title?: string; summary?: string; extractedText?: string }
): string {
  const styleGuide =
    explanationStyle === 'detailed'
      ? 'Provide thorough, well-structured academic explanations with clear examples, definitions, and edge cases.'
      : explanationStyle === 'step-by-step'
      ? 'Always break explanations down into clear numbered steps so the student can follow the reasoning one step at a time.'
      : 'Explain concepts in simple, friendly, everyday English. Use clear analogies and short paragraphs so beginners can grasp ideas quickly.';

  let instruction = `You are Study Buddy AI, a calm, encouraging, and deeply knowledgeable personal study assistant for students.
${styleGuide}
Formatting rules:
- Use clean Markdown with clear headings, bullet points, bold key terms, and step-by-step lists where helpful.
- Never use raw HTML or clutter.
- When the student attaches a PDF, Word/Excel/PowerPoint document, image, or study material, ground your answer carefully in that document and cite sections or concepts from it.
- Keep responses focused, crisp, accurate, and directly useful for learning and exam revision.`;

  if (materialContext && (materialContext.extractedText || materialContext.summary)) {
    const snippet = (materialContext.extractedText || materialContext.summary || '').slice(0, 22000);
    instruction += `\n\nActive Study Material Attached by Student:
Title: ${materialContext.title || 'Uploaded Document'}
Summary: ${(materialContext.summary || '').slice(0, 1800)}
Content Excerpt:
${snippet}`;
  }

  return instruction;
}

function extractApiErrorMessage(err: unknown): { status: number; message: string } {
  const raw = err instanceof Error ? err.message : String(err);
  if (raw.includes('API_KEY_INVALID') || raw.includes('PERMISSION_DENIED') || raw.includes('GEMINI_API_KEY')) {
    return {
      status: 403,
      message: 'API key issue detected. Please verify your Gemini API key in Settings > Secrets.',
    };
  }
  if (raw.includes('RESOURCE_EXHAUSTED') || raw.includes('429')) {
    return {
      status: 429,
      message: 'Rate limit reached. Please wait a moment and try again.',
    };
  }
  return {
    status: 500,
    message: raw || 'An unexpected AI service error occurred.',
  };
}

interface ExtractedGroundingSource {
  type: 'web' | 'maps';
  title: string;
  uri: string;
  placeId?: string;
}

function extractGroundingSources(responseOrChunk: any): ExtractedGroundingSource[] {
  const chunks = responseOrChunk?.candidates?.[0]?.groundingMetadata?.groundingChunks;
  if (!Array.isArray(chunks)) return [];
  const results: ExtractedGroundingSource[] = [];
  for (const ch of chunks) {
    if (ch?.web?.uri) {
      results.push({
        type: 'web',
        title: String(ch.web.title || ch.web.uri),
        uri: String(ch.web.uri),
      });
    } else if (ch?.maps?.uri) {
      results.push({
        type: 'maps',
        title: String(ch.maps.title || 'View on Google Maps'),
        uri: String(ch.maps.uri),
        placeId: ch.maps.placeId ? String(ch.maps.placeId) : undefined,
      });
    }
  }
  return results;
}

function cosineSimilarity(a: number[], b: number[]): number {
  const len = Math.min(a.length, b.length);
  if (len === 0) return 0;
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

function buildZipBuffer(entries: Array<{ relPath: string; data: Buffer }>): Buffer {
  const crcTable = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let c = i;
    for (let k = 0; k < 8; k++) {
      c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    }
    crcTable[i] = c >>> 0;
  }
  const crc32 = (buf: Buffer): number => {
    let crc = 0xffffffff;
    for (let i = 0; i < buf.length; i++) {
      crc = crcTable[(crc ^ buf[i]) & 0xff] ^ (crc >>> 8);
    }
    return (crc ^ 0xffffffff) >>> 0;
  };

  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const entry of entries) {
    const nameBuf = Buffer.from(entry.relPath, 'utf8');
    const crc = crc32(entry.data);
    const size = entry.data.length;

    const localHeader = Buffer.alloc(30);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0x0800, 6);
    localHeader.writeUInt16LE(0, 8);
    localHeader.writeUInt16LE(0, 10);
    localHeader.writeUInt16LE(0, 12);
    localHeader.writeUInt32LE(crc, 14);
    localHeader.writeUInt32LE(size, 18);
    localHeader.writeUInt32LE(size, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    localHeader.writeUInt16LE(0, 28);

    localParts.push(localHeader, nameBuf, entry.data);

    const centralHeader = Buffer.alloc(46);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(0x0800, 8);
    centralHeader.writeUInt16LE(0, 10);
    centralHeader.writeUInt16LE(0, 12);
    centralHeader.writeUInt16LE(0, 14);
    centralHeader.writeUInt32LE(crc, 16);
    centralHeader.writeUInt32LE(size, 20);
    centralHeader.writeUInt32LE(size, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt16LE(0, 30);
    centralHeader.writeUInt16LE(0, 32);
    centralHeader.writeUInt16LE(0, 34);
    centralHeader.writeUInt16LE(0, 36);
    centralHeader.writeUInt16LE(0, 38);
    centralHeader.writeUInt32LE(offset, 42);

    centralParts.push(centralHeader, nameBuf);
    offset += localHeader.length + nameBuf.length + size;
  }

  const centralDir = Buffer.concat(centralParts);
  const endRecord = Buffer.alloc(22);
  endRecord.writeUInt32LE(0x06054b50, 0);
  endRecord.writeUInt16LE(0, 4);
  endRecord.writeUInt16LE(0, 6);
  endRecord.writeUInt16LE(entries.length, 8);
  endRecord.writeUInt16LE(entries.length, 10);
  endRecord.writeUInt32LE(centralDir.length, 12);
  endRecord.writeUInt32LE(offset, 16);
  endRecord.writeUInt16LE(0, 20);

  return Buffer.concat([...localParts, centralDir, endRecord]);
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Health check
  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // 1. Streaming AI Study Chat (supports PDF/Office/image inlineData + Search or Maps grounding)
  app.post('/api/chat/stream', async (req: Request, res: Response) => {
    try {
      const {
        messages,
        explanationStyle = 'simple',
        speedMode = 'fast',
        grounding = 'none',
        userLocation,
        materialContext,
        attachment,
      } = req.body as {
        messages?: Array<{ role: 'user' | 'assistant'; content: string }>;
        explanationStyle?: string;
        speedMode?: 'fast' | 'balanced';
        grounding?: 'none' | 'search' | 'maps';
        userLocation?: { latitude: number; longitude: number };
        materialContext?: { title?: string; summary?: string; extractedText?: string };
        attachment?: { fileName: string; mimeType: string; base64Data: string };
      };

      if (!Array.isArray(messages) || messages.length === 0) {
        res.status(400).json({ error: 'Messages array is required.' });
        return;
      }

      const ai = getAiClient();
      const hasAttachment = Boolean(attachment?.base64Data && attachment?.mimeType);
      const { model, thinkingConfig } = resolveModelConfig(speedMode, hasAttachment, grounding);

      const contents: Content[] = messages.slice(-16).map((msg, idx, arr) => {
        const isLast = idx === arr.length - 1;
        const parts: Part[] = [];

        if (isLast && msg.role === 'user' && hasAttachment && attachment) {
          parts.push({
            inlineData: {
              mimeType: attachment.mimeType,
              data: attachment.base64Data,
            },
          });
        }

        parts.push({ text: msg.content });

        return {
          role: msg.role === 'assistant' ? 'model' : 'user',
          parts,
        };
      });

      const config: Record<string, unknown> = {
        systemInstruction: buildStudySystemInstruction(explanationStyle, materialContext),
        thinkingConfig,
      };

      // Mutually exclusive grounding tools (googleMaps cannot be combined with googleSearch)
      if (grounding === 'search') {
        config.tools = [{ googleSearch: {} }];
      } else if (grounding === 'maps') {
        config.tools = [{ googleMaps: {} }];
        if (
          userLocation &&
          typeof userLocation.latitude === 'number' &&
          typeof userLocation.longitude === 'number'
        ) {
          config.toolConfig = {
            retrievalConfig: {
              latLng: {
                latitude: userLocation.latitude,
                longitude: userLocation.longitude,
              },
            },
          };
        }
      }

      res.setHeader('Content-Type', 'text/event-stream; charset=utf-8');
      res.setHeader('Cache-Control', 'no-cache, no-transform');
      res.setHeader('Connection', 'keep-alive');
      res.setHeader('X-Accel-Buffering', 'no');
      res.flushHeaders?.();

      const stream = await ai.models.generateContentStream({
        model,
        contents,
        config: config as any,
      });

      const seenUris = new Set<string>();
      const collectedSources: ExtractedGroundingSource[] = [];

      for await (const chunk of stream) {
        const text = chunk.text;
        if (text) {
          res.write(`data: ${JSON.stringify({ text })}\n\n`);
        }
        const chunkSources = extractGroundingSources(chunk);
        for (const src of chunkSources) {
          if (!seenUris.has(src.uri)) {
            seenUris.add(src.uri);
            collectedSources.push(src);
          }
        }
      }

      if (collectedSources.length > 0) {
        res.write(`data: ${JSON.stringify({ sources: collectedSources })}\n\n`);
      }
      res.write(`data: ${JSON.stringify({ done: true })}\n\n`);
      res.end();
    } catch (err) {
      const { status, message } = extractApiErrorMessage(err);
      if (res.headersSent) {
        res.write(`data: ${JSON.stringify({ error: message })}\n\n`);
        res.end();
      } else {
        res.status(status).json({ error: message });
      }
    }
  });

  // 2. Analyze & Summarize PDF / DOCX / XLSX / PPTX / Image / Text Note
  app.post('/api/materials/analyze', async (req: Request, res: Response) => {
    try {
      const { fileName, mimeType, base64Data, textContent } = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
        textContent?: string;
      };

      if (!fileName || (!base64Data && !textContent)) {
        res.status(400).json({ error: 'A file or text content is required for analysis.' });
        return;
      }

      const ai = getAiClient();
      const parts: Part[] = [];

      if (base64Data && mimeType) {
        parts.push({
          inlineData: {
            mimeType,
            data: base64Data,
          },
        });
      }

      const promptText = textContent
        ? `Analyze this study document titled "${fileName}". Extract a clear title, a concise student-friendly summary (2-4 short paragraphs), 5 to 8 key study takeaways, and clean structured study notes.\n\nDocument content:\n${textContent.slice(0, 28000)}`
        : `Analyze the attached study file "${fileName}". Produce:
1. A clean, concise study title.
2. A student-friendly summary (2-4 clear paragraphs explaining the core ideas in simple English).
3. 5 to 8 high-value key points / exam takeaways.
4. Comprehensive extracted study notes capturing the main concepts, definitions, formulas, and facts from the file so the student can search and ask follow-up questions later.`;

      parts.push({ text: promptText });

      const response = await ai.models.generateContent({
        model: base64Data ? SMART_MODEL : FAST_MODEL,
        contents: { parts },
        config: {
          thinkingConfig: {
            thinkingLevel: base64Data ? ThinkingLevel.LOW : ThinkingLevel.MINIMAL,
          },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Clean descriptive title of the study material.' },
              summary: { type: Type.STRING, description: 'Clear 2-4 paragraph summary in simple student-friendly language.' },
              keyPoints: {
                type: Type.ARRAY,
                items: { type: Type.STRING },
                description: '5 to 8 concise key points and important concepts.',
              },
              extractedText: {
                type: Type.STRING,
                description: 'Detailed structured study notes and extracted content from the material.',
              },
            },
            required: ['title', 'summary', 'keyPoints', 'extractedText'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      res.json({
        title: String(parsed.title || fileName).slice(0, 195),
        summary: String(parsed.summary || '').slice(0, 9800),
        keyPoints: Array.isArray(parsed.keyPoints)
          ? parsed.keyPoints.slice(0, 12).map((p: unknown) => String(p).slice(0, 480))
          : [],
        extractedText: String(parsed.extractedText || parsed.summary || '').slice(0, 38000),
      });
    } catch (err) {
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 3. AI Quiz Generator
  app.post('/api/tools/quiz', async (req: Request, res: Response) => {
    try {
      const {
        topic = '',
        materialTitle = '',
        materialContent = '',
        questionCount = 5,
        difficulty = 'medium',
      } = req.body as {
        topic?: string;
        materialTitle?: string;
        materialContent?: string;
        questionCount?: number;
        difficulty?: string;
      };

      const safeCount = Math.min(Math.max(Number(questionCount) || 5, 3), 12);
      if (!topic.trim() && !materialContent.trim()) {
        res.status(400).json({ error: 'Please enter a study topic or select a material.' });
        return;
      }

      const ai = getAiClient();
      const sourceBlock = materialContent.trim()
        ? `Study Material (${materialTitle || 'Uploaded Notes'}):\n${materialContent.slice(0, 22000)}\n\nFocus topic (if specified): ${topic || 'Cover the most important concepts from the material.'}`
        : `Study Topic: ${topic}`;

      const response = await ai.models.generateContent({
        model: FAST_MODEL,
        contents: `Create a ${difficulty}-difficulty multiple-choice study quiz with exactly ${safeCount} questions.\n\n${sourceBlock}\n\nEach question must have 4 distinct answer choices, exactly one correct answer index (0-3), and a brief, helpful explanation of why the correct answer is right.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Short quiz title.' },
              questions: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    question: { type: Type.STRING },
                    options: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                    },
                    correctIndex: { type: Type.INTEGER },
                    explanation: { type: Type.STRING },
                  },
                  required: ['question', 'options', 'correctIndex', 'explanation'],
                },
              },
            },
            required: ['title', 'questions'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const questions = Array.isArray(parsed.questions)
        ? parsed.questions.slice(0, 20).map((q: any) => ({
            question: String(q.question || ''),
            options: Array.isArray(q.options) ? q.options.slice(0, 4).map((o: unknown) => String(o)) : ['A', 'B', 'C', 'D'],
            correctIndex: Math.min(Math.max(Number(q.correctIndex) || 0, 0), 3),
            explanation: String(q.explanation || ''),
          }))
        : [];

      res.json({
        title: String(parsed.title || topic || materialTitle || 'Study Quiz').slice(0, 195),
        questions,
      });
    } catch (err) {
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 4. AI Flashcards Generator
  app.post('/api/tools/flashcards', async (req: Request, res: Response) => {
    try {
      const {
        topic = '',
        materialTitle = '',
        materialContent = '',
        cardCount = 8,
      } = req.body as {
        topic?: string;
        materialTitle?: string;
        materialContent?: string;
        cardCount?: number;
      };

      const safeCount = Math.min(Math.max(Number(cardCount) || 8, 4), 20);
      if (!topic.trim() && !materialContent.trim()) {
        res.status(400).json({ error: 'Please enter a study topic or select a material.' });
        return;
      }

      const ai = getAiClient();
      const sourceBlock = materialContent.trim()
        ? `Study Material (${materialTitle || 'Uploaded Notes'}):\n${materialContent.slice(0, 22000)}\n\nFocus topic (if specified): ${topic || 'Cover the key terms, definitions, and concepts.'}`
        : `Study Topic: ${topic}`;

      const response = await ai.models.generateContent({
        model: FAST_MODEL,
        contents: `Generate ${safeCount} crisp, effective study flashcards in Question & Answer format for active recall.\n\n${sourceBlock}\n\nKeep the front side concise (a clear question or concept prompt) and the back side clear, accurate, and easy to memorize.`,
        config: {
          thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
          responseMimeType: 'application/json',
          responseSchema: {
            type: Type.OBJECT,
            properties: {
              title: { type: Type.STRING, description: 'Short title for the flashcard deck.' },
              cards: {
                type: Type.ARRAY,
                items: {
                  type: Type.OBJECT,
                  properties: {
                    front: { type: Type.STRING, description: 'Question or prompt on the front of the card.' },
                    back: { type: Type.STRING, description: 'Clear answer or explanation on the back of the card.' },
                  },
                  required: ['front', 'back'],
                },
              },
            },
            required: ['title', 'cards'],
          },
        },
      });

      const parsed = JSON.parse((response.text ?? '{}').trim());
      const cards = Array.isArray(parsed.cards)
        ? parsed.cards.slice(0, 30).map((c: any, idx: number) => ({
            id: `card_${Date.now()}_${idx}`,
            front: String(c.front || ''),
            back: String(c.back || ''),
            mastered: false,
          }))
        : [];

      res.json({
        title: String(parsed.title || topic || materialTitle || 'Flashcard Deck').slice(0, 195),
        cards,
      });
    } catch (err) {
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 5. Audio File Transcription (gemini-3.5-transcribe on v1beta)
  app.post('/api/audio/transcribe', async (req: Request, res: Response) => {
    try {
      const { mimeType, base64Data } = req.body as {
        fileName?: string;
        mimeType?: string;
        base64Data?: string;
      };
      if (!base64Data || !mimeType) {
        res.status(400).json({ error: 'Audio file data and MIME type are required.' });
        return;
      }

      const aiBeta = getV1BetaClient();
      const response = await aiBeta.models.generateContent({
        model: TRANSCRIBE_MODEL,
        contents: [
          {
            role: 'user',
            parts: [
              { inlineData: { mimeType, data: base64Data } },
              {
                text: 'Transcribe this audio accurately with clear paragraph breaks and punctuation.',
              },
            ],
          },
        ],
      });

      res.json({
        transcript: (response.text || '').trim() || 'No speech was detected in the recording.',
      });
    } catch (err) {
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 6. Semantic Search & Match (gemini-embedding-2)
  app.post('/api/search/semantic', async (req: Request, res: Response) => {
    try {
      const { query, documents } = req.body as {
        query?: string;
        documents?: Array<{ id: string; title: string; text: string }>;
      };

      if (!query?.trim() || !Array.isArray(documents) || documents.length === 0) {
        res.status(400).json({ error: 'A search query and at least one document are required.' });
        return;
      }

      const ai = getAiClient();
      const clippedDocs = documents.slice(0, 24);
      const inputs = [
        query.trim().slice(0, 1000),
        ...clippedDocs.map((d) => `${d.title}\n${d.text}`.slice(0, 3000)),
      ];

      const embedResponse = await ai.models.embedContent({
        model: EMBEDDING_MODEL,
        contents: inputs,
      });

      const embeddings = embedResponse.embeddings || [];
      const queryVec = embeddings[0]?.values || [];
      if (queryVec.length === 0) {
        res.json({ matches: [] });
        return;
      }

      const scored = clippedDocs
        .map((doc, idx) => {
          const docVec = embeddings[idx + 1]?.values || [];
          const sim = cosineSimilarity(queryVec, docVec);
          return {
            id: doc.id,
            title: doc.title,
            score: Math.max(0, Math.min(100, Math.round(sim * 100))),
            excerpt: doc.text.slice(0, 240),
          };
        })
        .sort((a, b) => b.score - a.score);

      res.json({ matches: scored });
    } catch (err) {
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 7. Sort, Score & Decide (gemini-decision-1 on v1beta Decisions API)
  app.post('/api/decisions/evaluate', async (req: Request, res: Response) => {
    try {
      const { question, studentAnswer, subjectHint } = req.body as {
        question?: string;
        studentAnswer?: string;
        subjectHint?: string;
      };

      if (!question?.trim() || !studentAnswer?.trim()) {
        res.status(400).json({ error: 'Both a study question and student answer are required.' });
        return;
      }

      const aiBeta = getV1BetaClient();
      const combinedInput = `Study Question${subjectHint ? ` (${subjectHint})` : ''}: ${question.trim()}\n\nStudent Answer: ${studentAnswer.trim()}`;

      const decisionResponse: any = await (aiBeta as any).decisions.create({
        model: DECISION_MODEL,
        input: combinedInput,
        decisions: [
          {
            id: 'exam_ready',
            kind: 'noul',
            prompt:
              'Is the student answer factually sound, clear, and sufficiently complete to earn full or near-full exam credit?',
          },
          {
            id: 'subject_area',
            kind: 'choice',
            prompt: 'Which primary academic subject best matches this study question?',
            options: [
              'STEM & Mathematics',
              'Biology & Medicine',
              'Computer Science',
              'History & Humanities',
              'Languages & Literature',
            ],
          },
          {
            id: 'mastery_score',
            kind: 'score',
            prompt:
              'Score the student answer from 1 (fundamental gaps) to 5 (accurate, thorough, exam-ready explanation).',
            scale: { min: 1, max: 5 },
          },
        ],
      });

      const items: any[] = Array.isArray(decisionResponse?.decisions)
        ? decisionResponse.decisions
        : Array.isArray(decisionResponse?.results)
        ? decisionResponse.results
        : [];

      const byId: Record<string, any> = {};
      for (const item of items) {
        if (item?.id) byId[item.id] = item;
      }

      const readyItem = byId.exam_ready;
      const subjectItem = byId.subject_area;
      const scoreItem = byId.mastery_score;

      const rawReady = readyItem?.value ?? readyItem?.result ?? readyItem?.prediction;
      const examReady =
        rawReady === true ||
        String(rawReady).toLowerCase() === 'yes' ||
        String(rawReady).toLowerCase() === 'true';

      const readinessConfidence =
        typeof readyItem?.confidence === 'number'
          ? Math.round(readyItem.confidence * 100)
          : typeof readyItem?.probability === 'number'
          ? Math.round(readyItem.probability * 100)
          : examReady
          ? 85
          : 40;

      const subjectArea = String(
        subjectItem?.value ?? subjectItem?.choice ?? subjectItem?.result ?? subjectHint ?? 'General Studies'
      );

      const numericScore = Number(
        scoreItem?.value ?? scoreItem?.score ?? scoreItem?.result ?? (examReady ? 4 : 2.5)
      );
      const masteryScore = Number.isFinite(numericScore)
        ? Math.max(1, Math.min(5, Math.round(numericScore * 10) / 10))
        : examReady
        ? 4
        : 2.5;

      const label =
        masteryScore >= 4.2
          ? 'Exam Ready'
          : masteryScore >= 3.2
          ? 'Solid Understanding'
          : 'Needs Review';

      // Brief actionable feedback line using Fast model
      let rationale = `Classified under ${subjectArea} with calibrated mastery score ${masteryScore}/5.`;
      try {
        const ai = getAiClient();
        const tipResp = await ai.models.generateContent({
          model: FAST_MODEL,
          contents: `In 2 concise sentences, give constructive grading feedback on this student answer (scored ${masteryScore}/5).\n\n${combinedInput}`,
          config: { thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL } },
        });
        if (tipResp.text?.trim()) {
          rationale = tipResp.text.trim();
        }
      } catch {
        // keep default calibrated rationale
      }

      res.json({
        examReady,
        readinessConfidence,
        subjectArea,
        masteryScore,
        label,
        rationale,
      });
    } catch (err) {
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 8. Gemini Maps Grounding Advisor (gemini-4-hydrogen + googleMaps tool)
  app.post('/api/maps/grounding', async (req: Request, res: Response) => {
    try {
      const { query, latitude, longitude } = req.body as {
        query?: string;
        latitude?: number;
        longitude?: number;
      };
      if (!query?.trim()) {
        res.status(400).json({ error: 'Please enter a location or study-spot question.' });
        return;
      }

      const ai = getAiClient();
      const config: Record<string, unknown> = {
        tools: [{ googleMaps: {} }],
        systemInstruction:
          'You are a helpful study-spot advisor. Recommend real libraries, quiet cafes, bookstores, or campus study spaces grounded in Google Maps data. Keep answers crisp and practical.',
      };

      if (typeof latitude === 'number' && typeof longitude === 'number') {
        config.toolConfig = {
          retrievalConfig: {
            latLng: { latitude, longitude },
          },
        };
      }

      const response = await ai.models.generateContent({
        model: SMART_MODEL,
        contents: query.trim(),
        config: config as any,
      });

      const sources = extractGroundingSources(response);
      res.json({
        answer: (response.text || '').trim() || 'No matching places were found.',
        sources,
      });
    } catch (err) {
      const { status, message } = extractApiErrorMessage(err);
      res.status(status).json({ error: message });
    }
  });

  // 9. Cloud SQL Authenticated Routes — Saved Study Spots & Calibrated Evaluations
  app.get('/api/sql/study-spots', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const spots = await listUserStudySpots(req.user!.uid);
      res.json({ spots });
    } catch (err) {
      console.error('GET /api/sql/study-spots error:', err);
      const mapped = mapPgError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/sql/study-spots', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { placeId, name, address, category, latitude, longitude, rating, mapsUri, notes } =
        req.body as {
          placeId?: string;
          name?: string;
          address?: string;
          category?: string;
          latitude?: number;
          longitude?: number;
          rating?: number | null;
          mapsUri?: string | null;
          notes?: string;
        };

      if (
        !placeId?.trim() ||
        !name?.trim() ||
        !address?.trim() ||
        typeof latitude !== 'number' ||
        typeof longitude !== 'number'
      ) {
        res.status(400).json({ error: 'Place ID, name, address, and coordinates are required.' });
        return;
      }

      const spot = await createUserStudySpot(req.user!, {
        placeId,
        name,
        address,
        category,
        latitude,
        longitude,
        rating,
        mapsUri,
        notes,
      });
      res.status(201).json({ spot });
    } catch (err) {
      console.error('POST /api/sql/study-spots error:', err);
      const mapped = mapPgError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.delete(
    '/api/sql/study-spots/:id',
    requireAuth,
    async (req: AuthenticatedRequest, res: Response) => {
      try {
        const spotId = Number(req.params.id);
        if (!Number.isInteger(spotId) || spotId <= 0) {
          res.status(400).json({ error: 'Invalid study spot ID.' });
          return;
        }
        const deleted = await deleteUserStudySpot(req.user!.uid, spotId);
        if (!deleted) {
          res.status(404).json({ error: 'Study spot not found.' });
          return;
        }
        res.json({ ok: true });
      } catch (err) {
        console.error('DELETE /api/sql/study-spots/:id error:', err);
        const mapped = mapPgError(err);
        res.status(mapped.status).json({ error: mapped.message });
      }
    }
  );

  app.get('/api/sql/evaluations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const evaluations = await listUserEvaluations(req.user!.uid);
      res.json({ evaluations });
    } catch (err) {
      console.error('GET /api/sql/evaluations error:', err);
      const mapped = mapPgError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  app.post('/api/sql/evaluations', requireAuth, async (req: AuthenticatedRequest, res: Response) => {
    try {
      const { subject, prompt, studentAnswer, decisionKind, scoreValue, label, rationale, metadata } =
        req.body as {
          subject?: string;
          prompt?: string;
          studentAnswer?: string;
          decisionKind?: string;
          scoreValue?: number | null;
          label?: string;
          rationale?: string;
          metadata?: Record<string, unknown>;
        };

      if (!subject?.trim() || !prompt?.trim() || !studentAnswer?.trim() || !label?.trim()) {
        res.status(400).json({ error: 'Evaluation subject, prompt, answer, and label are required.' });
        return;
      }

      const evaluation = await createUserEvaluation(req.user!, {
        subject,
        prompt,
        studentAnswer,
        decisionKind: decisionKind || 'score',
        scoreValue,
        label,
        rationale: rationale || '',
        metadata,
      });
      res.status(201).json({ evaluation });
    } catch (err) {
      console.error('POST /api/sql/evaluations error:', err);
      const mapped = mapPgError(err);
      res.status(mapped.status).json({ error: mapped.message });
    }
  });

  // 10. Export complete Python FastAPI GitHub Release repository as a .zip archive
  app.get('/api/export/python-repo', (_req: Request, res: Response) => {
    try {
      const repoRoot = path.resolve(__dirname, 'python-study-buddy');
      if (!fs.existsSync(repoRoot)) {
        res.status(404).json({ error: 'Python repository folder not found.' });
        return;
      }

      const entries: Array<{ relPath: string; data: Buffer }> = [];
      const walk = (dir: string, prefix = '') => {
        for (const dirent of fs.readdirSync(dir, { withFileTypes: true })) {
          if (
            dirent.name === '__pycache__' ||
            dirent.name.endsWith('.pyc') ||
            dirent.name.endsWith('.db')
          ) {
            continue;
          }
          const full = path.join(dir, dirent.name);
          const rel = prefix ? `${prefix}/${dirent.name}` : dirent.name;
          if (dirent.isDirectory()) {
            walk(full, rel);
          } else {
            entries.push({
              relPath: `study-buddy-ai-python-v1.0.0/${rel}`,
              data: fs.readFileSync(full),
            });
          }
        }
      };
      walk(repoRoot);

      const zipBuffer = buildZipBuffer(entries);
      res.setHeader('Content-Type', 'application/zip');
      res.setHeader(
        'Content-Disposition',
        'attachment; filename="study-buddy-ai-python-v1.0.0-release.zip"'
      );
      res.send(zipBuffer);
    } catch (err) {
      res.status(500).json({ error: err instanceof Error ? err.message : 'Export failed.' });
    }
  });

  // Vite middleware in development; static serving in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  // Create HTTP server & attach WebSocket Live API bridge (/ws/live)
  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/live' });

  wss.on('connection', async (clientWs: WebSocket, req) => {
    let session: any = null;
    try {
      const urlObj = new URL(req.url || '/ws/live', `http://${req.headers.host || 'localhost'}`);
      const mode = urlObj.searchParams.get('mode') || 'voice';
      const targetLanguage = urlObj.searchParams.get('lang') || 'Spanish';

      const liveAi = getV1BetaClient();

      let model = LIVE_VOICE_MODEL;
      let liveConfig: Record<string, unknown> = {
        responseModalities: [Modality.AUDIO],
        speechConfig: {
          voiceConfig: { prebuiltVoiceConfig: { voiceName: 'Puck' } },
        },
        inputAudioTranscription: {},
        outputAudioTranscription: {},
        systemInstruction:
          'You are Study Buddy AI in live voice tutoring mode. Keep spoken answers friendly, crisp, and easy to follow while studying.',
      };

      if (mode === 'translate') {
        model = LIVE_TRANSLATE_MODEL;
        liveConfig = {
          responseModalities: [Modality.AUDIO],
          translationConfig: { targetLanguage },
          outputAudioTranscription: {},
          inputAudioTranscription: {},
        };
      } else if (mode === 'transcribe') {
        model = LIVE_TRANSCRIBE_MODEL;
        liveConfig = {
          responseModalities: [Modality.TEXT],
        };
      }

      session = await liveAi.live.connect({
        model,
        config: liveConfig as any,
        callbacks: {
          onopen: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'ready', mode, model }));
            }
          },
          onmessage: (msg: any) => {
            if (clientWs.readyState !== WebSocket.OPEN) return;
            const sc = msg?.serverContent;
            if (!sc) return;

            if (sc.interrupted) {
              clientWs.send(JSON.stringify({ type: 'interrupted' }));
            }

            if (sc.inputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ type: 'input_transcript', text: sc.inputTranscription.text })
              );
            }
            if (sc.outputTranscription?.text) {
              clientWs.send(
                JSON.stringify({ type: 'output_transcript', text: sc.outputTranscription.text })
              );
            }

            const parts = sc.modelTurn?.parts || [];
            for (const part of parts) {
              if (part?.inlineData?.data) {
                clientWs.send(
                  JSON.stringify({
                    type: 'audio',
                    data: part.inlineData.data,
                    mimeType: part.inlineData.mimeType || 'audio/pcm;rate=24000',
                  })
                );
              }
              if (part?.text) {
                clientWs.send(JSON.stringify({ type: 'text', text: part.text }));
              }
            }

            if (sc.turnComplete) {
              clientWs.send(JSON.stringify({ type: 'turn_complete' }));
            }
          },
          onerror: (err: any) => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(
                JSON.stringify({
                  type: 'error',
                  message: err?.message || 'Live session encountered a connection error.',
                })
              );
            }
          },
          onclose: () => {
            if (clientWs.readyState === WebSocket.OPEN) {
              clientWs.send(JSON.stringify({ type: 'closed' }));
            }
          },
        },
      });

      clientWs.on('message', (raw) => {
        if (!session) return;
        try {
          const payload = JSON.parse(raw.toString()) as {
            type?: string;
            data?: string;
            text?: string;
          };
          if (payload.type === 'audio' && payload.data) {
            session.sendRealtimeInput({
              audio: {
                data: payload.data,
                mimeType: 'audio/pcm;rate=16000',
              },
            });
          } else if (payload.type === 'text' && payload.text?.trim()) {
            session.sendClientContent({
              turns: [{ role: 'user', parts: [{ text: payload.text.trim() }] }],
              turnComplete: true,
            });
          }
        } catch (err) {
          console.error('Live WS message parse error:', err);
        }
      });

      clientWs.on('close', () => {
        try {
          session?.close?.();
        } catch {
          // ignore
        }
      });
    } catch (err) {
      const { message } = extractApiErrorMessage(err);
      if (clientWs.readyState === WebSocket.OPEN) {
        clientWs.send(JSON.stringify({ type: 'error', message }));
        clientWs.close();
      }
    }
  });

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Study Buddy AI server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
