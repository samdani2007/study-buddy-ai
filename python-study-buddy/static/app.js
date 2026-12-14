(() => {
  let activeChatId = null;
  let thread = [];
  let pendingAttachment = null;
  let timerSeconds = 25 * 60;
  let timerInterval = null;

  const $ = (id) => document.getElementById(id);

  // Theme toggle
  if (localStorage.getItem('sb_py_theme') === 'dark') {
    document.documentElement.classList.add('dark');
  }
  $('themeToggle').addEventListener('click', () => {
    const dark = document.documentElement.classList.toggle('dark');
    localStorage.setItem('sb_py_theme', dark ? 'dark' : 'light');
  });

  // View switching
  function showView(name) {
    document.querySelectorAll('.view').forEach((v) => v.classList.remove('active'));
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.toggle('active', b.dataset.view === name));
    const target = $(`view-${name}`);
    if (target) target.classList.add('active');
    if (name === 'materials') loadMaterials();
  }

  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.addEventListener('click', () => showView(btn.dataset.view));
  });

  document.querySelectorAll('.starter-card').forEach((card) => {
    card.addEventListener('click', () => {
      if (card.dataset.nav) {
        showView(card.dataset.nav);
      } else if (card.dataset.prompt) {
        $('chatInput').value = card.dataset.prompt;
        $('chatForm').requestSubmit();
      }
    });
  });

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const str = String(reader.result || '');
        resolve(str.includes(',') ? str.split(',')[1] : str);
      };
      reader.onerror = reject;
      reader.readAsDataURL(file);
    });
  }

  function appendMessageBubble(role, text) {
    const welcome = $('welcomeScreen');
    if (welcome) welcome.classList.add('hidden');
    const el = document.createElement('div');
    el.className = `msg ${role}`;
    el.textContent = text;
    $('chatMessages').appendChild(el);
    $('chatMessages').scrollTop = $('chatMessages').scrollHeight;
    return el;
  }

  async function loadChats() {
    const res = await fetch('/api/chats');
    const chats = await res.json();
    const list = $('chatHistoryList');
    list.innerHTML = '';
    for (const chat of chats) {
      const row = document.createElement('div');
      row.className = `history-item ${chat.id === activeChatId ? 'active' : ''}`;
      const label = document.createElement('span');
      label.textContent = chat.title;
      label.style.overflow = 'hidden';
      label.style.textOverflow = 'ellipsis';
      label.style.whiteSpace = 'nowrap';
      row.appendChild(label);
      row.addEventListener('click', () => openChat(chat.id));
      list.appendChild(row);
    }
  }

  async function openChat(chatId) {
    activeChatId = chatId;
    showView('chat');
    const res = await fetch(`/api/chats/${encodeURIComponent(chatId)}/messages`);
    const msgs = await res.json();
    thread = msgs.map((m) => ({ role: m.role, content: m.content }));
    const box = $('chatMessages');
    box.innerHTML = '';
    for (const m of thread) appendMessageBubble(m.role, m.content);
    loadChats();
  }

  $('newChatBtn').addEventListener('click', () => {
    activeChatId = null;
    thread = [];
    showView('chat');
    const box = $('chatMessages');
    box.innerHTML = '';
    const welcome = document.createElement('div');
    welcome.className = 'welcome';
    welcome.id = 'welcomeScreen';
    welcome.innerHTML = '<h1>What would you like to study today?</h1><p>Start typing below or attach a PDF/image.</p>';
    box.appendChild(welcome);
    loadChats();
  });

  $('fileInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    const base64Data = await readFileAsBase64(file);
    pendingAttachment = {
      fileName: file.name,
      mimeType: file.type || 'application/pdf',
      base64Data,
    };
    const bar = $('attachmentBar');
    bar.textContent = `Attached: ${file.name}`;
    bar.classList.remove('hidden');
  });

  $('chatForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const text = $('chatInput').value.trim();
    if (!text && !pendingAttachment) return;
    const prompt = text || `Please summarize "${pendingAttachment.fileName}".`;

    $('chatInput').value = '';
    const att = pendingAttachment;
    pendingAttachment = null;
    $('attachmentBar').classList.add('hidden');

    thread.push({ role: 'user', content: prompt });
    appendMessageBubble('user', att ? `[${att.fileName}]\n${prompt}` : prompt);
    const botBubble = appendMessageBubble('assistant', 'Answering...');
    $('sendBtn').disabled = true;

    try {
      const res = await fetch('/api/chat/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          chatId: activeChatId,
          messages: thread,
          speedMode: $('speedSelect').value,
          explanationStyle: $('styleSelect').value,
          attachment: att,
        }),
      });
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let reply = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() || '';
        for (const line of lines) {
          if (!line.startsWith('data:')) continue;
          const evt = JSON.parse(line.slice(5).trim());
          if (evt.chatId) activeChatId = evt.chatId;
          if (evt.error) throw new Error(evt.error);
          if (evt.text) {
            reply += evt.text;
            botBubble.textContent = reply;
            $('chatMessages').scrollTop = $('chatMessages').scrollHeight;
          }
        }
      }
      thread.push({ role: 'assistant', content: reply });
      loadChats();
    } catch (err) {
      botBubble.textContent = `Error: ${err.message}`;
    } finally {
      $('sendBtn').disabled = false;
    }
  });

  // Materials
  async function loadMaterials() {
    const res = await fetch('/api/materials');
    const items = await res.json();
    const list = $('materialsList');
    list.innerHTML = '';
    for (const m of items) {
      const card = document.createElement('div');
      card.className = 'glass card-box';
      card.style.flexDirection = 'column';
      card.style.alignItems = 'flex-start';
      const title = document.createElement('strong');
      title.textContent = m.title;
      const summary = document.createElement('p');
      summary.textContent = m.summary;
      card.append(title, summary);
      list.appendChild(card);
    }
  }

  $('analyzeMaterialBtn').addEventListener('click', async () => {
    const file = $('materialFileInput').files?.[0];
    if (!file) return;
    $('materialStatus').textContent = 'Analyzing...';
    const base64Data = await readFileAsBase64(file);
    const res = await fetch('/api/materials/analyze', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        fileName: file.name,
        mimeType: file.type || 'application/pdf',
        base64Data,
      }),
    });
    const data = await res.json();
    $('materialStatus').textContent = res.ok ? `Saved "${data.title}"` : data.detail || 'Error';
    loadMaterials();
  });

  // Quiz Generator
  $('generateQuizBtn').addEventListener('click', async () => {
    const topic = $('quizTopic').value.trim();
    if (!topic) return;
    $('quizContainer').textContent = 'Generating quiz...';
    const res = await fetch('/api/tools/quiz', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, difficulty: $('quizDifficulty').value, questionCount: 5 }),
    });
    const data = await res.json();
    const container = $('quizContainer');
    container.innerHTML = '';
    if (!res.ok) {
      container.textContent = data.detail || 'Could not generate quiz.';
      return;
    }
    (data.questions || []).forEach((q, idx) => {
      const box = document.createElement('div');
      box.className = 'glass card-box';
      box.style.flexDirection = 'column';
      box.style.alignItems = 'flex-start';
      const heading = document.createElement('strong');
      heading.textContent = `${idx + 1}. ${q.question}`;
      box.appendChild(heading);
      const feedback = document.createElement('div');
      feedback.className = 'muted';
      (q.options || []).forEach((opt, optIdx) => {
        const btn = document.createElement('button');
        btn.className = 'ghost-btn';
        btn.textContent = opt;
        btn.addEventListener('click', () => {
          feedback.textContent =
            optIdx === q.correctIndex
              ? `Correct! ${q.explanation}`
              : `Not quite. ${q.explanation}`;
        });
        box.appendChild(btn);
      });
      box.appendChild(feedback);
      container.appendChild(box);
    });
  });

  // Flashcards
  $('generateCardsBtn').addEventListener('click', async () => {
    const topic = $('flashcardTopic').value.trim();
    if (!topic) return;
    $('flashcardsContainer').textContent = 'Creating flashcards...';
    const res = await fetch('/api/tools/flashcards', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, cardCount: 8 }),
    });
    const data = await res.json();
    const container = $('flashcardsContainer');
    container.innerHTML = '';
    if (!res.ok) {
      container.textContent = data.detail || 'Could not generate flashcards.';
      return;
    }
    (data.cards || []).forEach((card) => {
      let flipped = false;
      const el = document.createElement('div');
      el.className = 'glass flashcard';
      const body = document.createElement('div');
      body.textContent = card.front;
      const hint = document.createElement('span');
      hint.className = 'muted';
      hint.textContent = 'Click to flip';
      el.append(body, hint);
      el.addEventListener('click', () => {
        flipped = !flipped;
        body.textContent = flipped ? card.back : card.front;
        hint.textContent = flipped ? 'Answer (click to show question)' : 'Question (click to flip)';
      });
      container.appendChild(el);
    });
  });

  // Focus Timer
  function renderTimer() {
    const m = String(Math.floor(timerSeconds / 60)).padStart(2, '0');
    const s = String(timerSeconds % 60).padStart(2, '0');
    $('timerDisplay').textContent = `${m}:${s}`;
  }

  $('timerToggleBtn').addEventListener('click', () => {
    if (timerInterval) {
      clearInterval(timerInterval);
      timerInterval = null;
      $('timerToggleBtn').textContent = 'Resume';
      return;
    }
    $('timerToggleBtn').textContent = 'Pause';
    timerInterval = setInterval(() => {
      if (timerSeconds <= 1) {
        clearInterval(timerInterval);
        timerInterval = null;
        timerSeconds = 25 * 60;
        $('timerToggleBtn').textContent = 'Start Focus';
        fetch('/api/sessions', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ activityType: 'timer', label: '25m Focus Session', durationMinutes: 25 }),
        });
      } else {
        timerSeconds -= 1;
      }
      renderTimer();
    }, 1000);
  });

  $('timerResetBtn').addEventListener('click', () => {
    clearInterval(timerInterval);
    timerInterval = null;
    timerSeconds = 25 * 60;
    $('timerToggleBtn').textContent = 'Start Focus';
    renderTimer();
  });

  loadChats();
})();
