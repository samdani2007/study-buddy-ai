import React, { useCallback, useEffect, useState } from 'react';
import {
  APIProvider,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  Pin,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  Bookmark,
  Compass,
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
  Sparkles,
  Star,
  Trash2,
} from 'lucide-react';
import { User } from 'firebase/auth';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { GroundingSource, SavedStudySpot } from '../types';
import {
  askMapsStudyAdvisor,
  deleteStudySpotFromSql,
  fetchSavedStudySpots,
  saveStudySpotToSql,
} from '../lib/api';

interface PlaceSearchResult {
  id: string;
  name: string;
  address: string;
  lat: number;
  lng: number;
  rating: number | null;
  mapsUri: string | null;
}

interface StudySpotsMapViewProps {
  user: User | null;
  onSignIn: () => void;
}

const DEFAULT_CENTER = { lat: 37.4275, lng: -122.1697 };

const QUICK_QUERIES = [
  { label: 'Quiet Libraries', query: 'public library quiet study' },
  { label: 'Study Cafes', query: 'coffee shop wifi study' },
  { label: 'University Libraries', query: 'university library study hall' },
  { label: 'Bookstores', query: 'independent bookstore reading' },
];

interface PlacesLibraryLike {
  Place: {
    searchByText: (request: {
      textQuery: string;
      fields: string[];
      locationBias?: {
        center: { lat: number; lng: number };
        radius: number;
      };
      maxResultCount?: number;
    }) => Promise<{ places?: unknown[] }>;
  };
}

interface MapViewportControllerProps {
  targetCenter: { lat: number; lng: number } | null;
  placesLib: PlacesLibraryLike | null;
  onPlacesLoaded: (lib: PlacesLibraryLike) => void;
}

function MapViewportController({ targetCenter, onPlacesLoaded }: MapViewportControllerProps) {
  const map = useMap();
  const placesLib = useMapsLibrary('places');

  useEffect(() => {
    if (placesLib) {
      onPlacesLoaded(placesLib as unknown as PlacesLibraryLike);
    }
  }, [placesLib, onPlacesLoaded]);

  useEffect(() => {
    if (map && targetCenter) {
      map.panTo(targetCenter);
      map.setZoom(14);
    }
  }, [map, targetCenter]);

  return null;
}

export const StudySpotsMapView: React.FC<StudySpotsMapViewProps> = ({ user, onSignIn }) => {
  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined;

  const [placesLib, setPlacesLib] = useState<PlacesLibraryLike | null>(null);
  const [center, setCenter] = useState<{ lat: number; lng: number }>(DEFAULT_CENTER);
  const [panTarget, setPanTarget] = useState<{ lat: number; lng: number } | null>(null);
  const [searchText, setSearchText] = useState('quiet study library');
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [results, setResults] = useState<PlaceSearchResult[]>([]);
  const [selectedPlace, setSelectedPlace] = useState<PlaceSearchResult | null>(null);

  // Saved study spots in Cloud SQL
  const [savedSpots, setSavedSpots] = useState<SavedStudySpot[]>([]);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [sqlNotice, setSqlNotice] = useState<string | null>(null);

  // Gemini Maps Grounding Advisor
  const [advisorPrompt, setAdvisorPrompt] = useState('');
  const [advisorLoading, setAdvisorLoading] = useState(false);
  const [advisorAnswer, setAdvisorAnswer] = useState<string | null>(null);
  const [advisorSources, setAdvisorSources] = useState<GroundingSource[]>([]);
  const [advisorError, setAdvisorError] = useState<string | null>(null);

  const handlePlacesLoaded = useCallback((lib: PlacesLibraryLike) => {
    setPlacesLib(lib);
  }, []);

  // Load saved study spots from Cloud SQL when signed in
  useEffect(() => {
    if (!user) {
      setSavedSpots([]);
      return;
    }
    let active = true;
    fetchSavedStudySpots()
      .then((spots) => {
        if (active) setSavedSpots(spots);
      })
      .catch((err) => {
        console.error('Could not fetch saved study spots:', err);
      });
    return () => {
      active = false;
    };
  }, [user]);

  const handleLocateMe = () => {
    if (!navigator.geolocation) {
      setSearchError('Geolocation is not supported in this browser.');
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const next = { lat: pos.coords.latitude, lng: pos.coords.longitude };
        setCenter(next);
        setPanTarget(next);
        setSearchError(null);
      },
      () => {
        setSearchError('Location permission denied. You can still search any city or campus.');
      },
      { enableHighAccuracy: false, timeout: 8000 }
    );
  };

  const runPlaceSearch = async (queryOverride?: string) => {
    const q = (queryOverride ?? searchText).trim();
    if (!q) return;
    if (!placesLib) {
      setSearchError('Map search library is still loading. Please try again in a moment.');
      return;
    }

    setSearching(true);
    setSearchError(null);
    try {
      const { Place } = placesLib;
      const response = await Place.searchByText({
        textQuery: q,
        fields: ['id', 'displayName', 'formattedAddress', 'location', 'rating', 'googleMapsURI'],
        locationBias: {
          center,
          radius: 8000,
        },
        maxResultCount: 10,
      });

      const found: PlaceSearchResult[] = (response.places || [])
        .map((p: any): PlaceSearchResult | null => {
          const loc = p.location;
          const lat = typeof loc?.lat === 'function' ? loc.lat() : Number(loc?.lat);
          const lng = typeof loc?.lng === 'function' ? loc.lng() : Number(loc?.lng);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          return {
            id: String(p.id || `${lat}_${lng}`),
            name: String(p.displayName || 'Study Spot'),
            address: String(p.formattedAddress || ''),
            lat,
            lng,
            rating: typeof p.rating === 'number' ? p.rating : null,
            mapsUri: p.googleMapsURI ? String(p.googleMapsURI) : null,
          };
        })
        .filter((x: PlaceSearchResult | null): x is PlaceSearchResult => x !== null);

      setResults(found);
      if (found.length > 0) {
        setSelectedPlace(found[0]);
        setPanTarget({ lat: found[0].lat, lng: found[0].lng });
      } else {
        setSearchError('No matching study spots found nearby. Try including a city name.');
      }
    } catch (err) {
      setSearchError(
        err instanceof Error ? err.message : 'Unable to search places right now.'
      );
    } finally {
      setSearching(false);
    }
  };

  const handleSaveSpot = async (place: PlaceSearchResult) => {
    if (!user) {
      setSqlNotice('Sign in with Google to save favorite study spots.');
      return;
    }
    setSavingId(place.id);
    setSqlNotice(null);
    try {
      const saved = await saveStudySpotToSql({
        placeId: place.id,
        name: place.name,
        address: place.address || 'Saved location',
        category: 'study_spot',
        latitude: place.lat,
        longitude: place.lng,
        rating: place.rating,
        mapsUri: place.mapsUri,
      });
      setSavedSpots((prev) => [saved, ...prev]);
      setSqlNotice(`Saved "${place.name}" to your study spots.`);
    } catch (err) {
      setSqlNotice(err instanceof Error ? err.message : 'Could not save study spot.');
    } finally {
      setSavingId(null);
    }
  };

  const handleRemoveSavedSpot = async (spotId: number) => {
    try {
      await deleteStudySpotFromSql(spotId);
      setSavedSpots((prev) => prev.filter((s) => s.id !== spotId));
    } catch (err) {
      setSqlNotice(err instanceof Error ? err.message : 'Could not remove spot.');
    }
  };

  const handleAskAdvisor = async (e: React.FormEvent) => {
    e.preventDefault();
    const q = advisorPrompt.trim();
    if (!q) return;
    setAdvisorLoading(true);
    setAdvisorError(null);
    try {
      const res = await askMapsStudyAdvisor({
        query: q,
        latitude: center.lat,
        longitude: center.lng,
      });
      setAdvisorAnswer(res.answer);
      setAdvisorSources(res.sources || []);
    } catch (err) {
      setAdvisorError(err instanceof Error ? err.message : 'Advisor could not reach Maps.');
    } finally {
      setAdvisorLoading(false);
    }
  };

  return (
    <div className="flex-1 min-h-0 overflow-y-auto px-5 sm:px-8 py-5">
      <div className="max-w-6xl mx-auto space-y-5 pb-8">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="font-display text-[26px] font-semibold tracking-[-0.02em] text-zinc-900 dark:text-zinc-50">
              Study Spots Explorer
            </h1>
            <p className="mt-1 text-sm text-zinc-600 dark:text-zinc-400">
              Discover quiet libraries, campus reading rooms, and cafes on Google Maps — and bookmark your favorites.
            </p>
          </div>
          <button
            type="button"
            onClick={handleLocateMe}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-[14px] liquid-glass-interactive text-[13.5px] font-medium text-zinc-800 dark:text-zinc-100 cursor-pointer shrink-0 self-start"
          >
            <Navigation className="w-4 h-4 text-[#4F46E5] dark:text-[#A5B4FC]" />
            <span>Use My Location</span>
          </button>
        </div>

        {/* Search Controls */}
        <div className="rounded-[22px] liquid-glass p-4 space-y-3">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void runPlaceSearch();
            }}
            className="flex flex-col sm:flex-row gap-2.5"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={searchText}
                onChange={(e) => setSearchText(e.target.value)}
                placeholder="Search libraries, study cafes, or campuses (e.g., quiet library in Austin)..."
                aria-label="Search study spots"
                className="w-full pl-10 pr-4 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
              />
            </div>
            <button
              type="submit"
              disabled={searching}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer disabled:opacity-60 whitespace-nowrap"
            >
              {searching ? <Loader2 className="w-4 h-4 animate-spin" /> : <Compass className="w-4 h-4" />}
              <span>Find Spots</span>
            </button>
          </form>

          <div className="flex flex-wrap gap-2">
            {QUICK_QUERIES.map((item) => (
              <button
                key={item.label}
                type="button"
                onClick={() => {
                  setSearchText(item.query);
                  void runPlaceSearch(item.query);
                }}
                className="px-3 py-1.5 rounded-[11px] liquid-glass-interactive text-xs font-medium text-zinc-700 dark:text-zinc-200 cursor-pointer"
              >
                {item.label}
              </button>
            ))}
          </div>

          {searchError && (
            <p className="text-xs text-rose-600 dark:text-rose-400">{searchError}</p>
          )}
          {sqlNotice && (
            <p className="text-xs text-[#4F46E5] dark:text-[#A5B4FC]">{sqlNotice}</p>
          )}
        </div>

        {/* Map + Results Split */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Interactive Google Map */}
          <div className="lg:col-span-8 rounded-[24px] overflow-hidden liquid-glass p-2">
            {apiKey ? (
              <div className="w-full h-[460px] rounded-[18px] overflow-hidden">
                <APIProvider apiKey={apiKey} language="en">
                  <GoogleMap
                    defaultCenter={DEFAULT_CENTER}
                    defaultZoom={13}
                    mapId="DEMO_MAP_ID"
                    internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
                    gestureHandling="greedy"
                    style={{ width: '100%', height: '100%' }}
                  >
                    <MapViewportController
                      targetCenter={panTarget}
                      placesLib={placesLib}
                      onPlacesLoaded={handlePlacesLoaded}
                    />

                    {results.map((place) => (
                      <AdvancedMarker
                        key={place.id}
                        position={{ lat: place.lat, lng: place.lng }}
                        title={place.name}
                        onClick={() => setSelectedPlace(place)}
                      >
                        <Pin background="#4F46E5" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
                      </AdvancedMarker>
                    ))}

                    {savedSpots.map((spot) => (
                      <AdvancedMarker
                        key={`saved_${spot.id}`}
                        position={{ lat: spot.latitude, lng: spot.longitude }}
                        title={spot.name}
                        onClick={() =>
                          setSelectedPlace({
                            id: spot.placeId,
                            name: spot.name,
                            address: spot.address,
                            lat: spot.latitude,
                            lng: spot.longitude,
                            rating: spot.rating,
                            mapsUri: spot.mapsUri,
                          })
                        }
                      >
                        <Pin background="#10B981" borderColor="#FFFFFF" glyphColor="#FFFFFF" />
                      </AdvancedMarker>
                    ))}

                    {selectedPlace && (
                      <InfoWindow
                        position={{ lat: selectedPlace.lat, lng: selectedPlace.lng }}
                        onCloseClick={() => setSelectedPlace(null)}
                      >
                        <div className="max-w-[230px] p-1 text-zinc-900">
                          <div className="font-semibold text-sm">{selectedPlace.name}</div>
                          {selectedPlace.address && (
                            <div className="text-xs text-zinc-600 mt-0.5">{selectedPlace.address}</div>
                          )}
                          <div className="mt-2 flex items-center gap-2">
                            {selectedPlace.rating !== null && (
                              <span className="text-xs font-medium text-amber-600">
                                ★ {selectedPlace.rating.toFixed(1)}
                              </span>
                            )}
                            {selectedPlace.mapsUri && (
                              <a
                                href={selectedPlace.mapsUri}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-xs font-medium text-indigo-600 hover:underline inline-flex items-center gap-1"
                              >
                                <span>Google Maps</span>
                                <ExternalLink className="w-3 h-3" />
                              </a>
                            )}
                          </div>
                        </div>
                      </InfoWindow>
                    )}
                  </GoogleMap>
                </APIProvider>
              </div>
            ) : (
              <div className="h-[460px] flex items-center justify-center p-8 text-center text-sm text-zinc-500">
                Google Maps API key is not configured yet.
              </div>
            )}
          </div>

          {/* Search Results & Saved Spots Sidebar */}
          <div className="lg:col-span-4 space-y-4">
            <div className="rounded-[22px] liquid-glass p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  Nearby Results ({results.length})
                </h2>
              </div>

              {results.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400 leading-relaxed py-2">
                  Click &ldquo;Find Spots&rdquo; or pick a category above to search real libraries and cafes on Google Maps.
                </p>
              ) : (
                <div className="space-y-2 max-h-[260px] overflow-y-auto pr-1">
                  {results.map((place) => (
                    <div
                      key={place.id}
                      className={`p-3 rounded-[14px] border transition-all ${
                        selectedPlace?.id === place.id
                          ? 'border-[#4F46E5]/60 bg-indigo-500/10'
                          : 'border-white/70 dark:border-white/10 bg-white/50 dark:bg-white/[0.04]'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedPlace(place);
                          setPanTarget({ lat: place.lat, lng: place.lng });
                        }}
                        className="w-full text-left cursor-pointer"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="text-[13.5px] font-semibold text-zinc-900 dark:text-zinc-100 leading-snug">
                            {place.name}
                          </span>
                          {place.rating !== null && (
                            <span className="inline-flex items-center gap-0.5 text-xs font-medium text-amber-600 dark:text-amber-400 shrink-0">
                              <Star className="w-3 h-3 fill-current" />
                              {place.rating.toFixed(1)}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-0.5 line-clamp-2">
                          {place.address}
                        </p>
                      </button>

                      <div className="mt-2.5 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => void handleSaveSpot(place)}
                          disabled={savingId === place.id}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#4F46E5]/12 text-[#4F46E5] dark:text-[#A5B4FC] text-xs font-medium hover:bg-[#4F46E5]/20 cursor-pointer"
                        >
                          <Bookmark className="w-3 h-3" />
                          <span>{savingId === place.id ? 'Saving...' : 'Save Spot'}</span>
                        </button>

                        {place.mapsUri && (
                          <a
                            href={place.mapsUri}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="inline-flex items-center gap-1 text-xs text-zinc-600 dark:text-zinc-400 hover:text-[#4F46E5]"
                          >
                            <span>Directions</span>
                            <ExternalLink className="w-3 h-3" />
                          </a>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Saved Study Spots */}
            <div className="rounded-[22px] liquid-glass p-4 space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-sm font-semibold text-zinc-900 dark:text-zinc-100">
                  My Saved Spots ({savedSpots.length})
                </h2>
              </div>
              {!user ? (
                <div className="space-y-2.5 py-1">
                  <p className="text-xs text-zinc-500 dark:text-zinc-400">
                    Sign in to save your favorite study libraries and cafes to your account.
                  </p>
                  <button
                    type="button"
                    onClick={onSignIn}
                    className="px-3.5 py-1.5 rounded-[11px] liquid-btn-primary text-xs font-medium cursor-pointer"
                  >
                    Sign in with Google
                  </button>
                </div>
              ) : savedSpots.length === 0 ? (
                <p className="text-xs text-zinc-500 dark:text-zinc-400">
                  No saved spots yet. Click &ldquo;Save Spot&rdquo; on any place above.
                </p>
              ) : (
                <div className="space-y-2 max-h-[200px] overflow-y-auto pr-1">
                  {savedSpots.map((spot) => (
                    <div
                      key={spot.id}
                      className="flex items-start justify-between gap-2 p-2.5 rounded-[13px] bg-white/55 dark:bg-white/[0.04] border border-white/70 dark:border-white/10"
                    >
                      <button
                        type="button"
                        onClick={() => {
                          setPanTarget({ lat: spot.latitude, lng: spot.longitude });
                          setSelectedPlace({
                            id: spot.placeId,
                            name: spot.name,
                            address: spot.address,
                            lat: spot.latitude,
                            lng: spot.longitude,
                            rating: spot.rating,
                            mapsUri: spot.mapsUri,
                          });
                        }}
                        className="text-left min-w-0 flex-1 cursor-pointer"
                      >
                        <div className="text-xs font-semibold text-zinc-900 dark:text-zinc-100 truncate">
                          {spot.name}
                        </div>
                        <div className="text-[11px] text-zinc-500 dark:text-zinc-400 truncate">
                          {spot.address}
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveSavedSpot(spot.id)}
                        aria-label={`Remove ${spot.name}`}
                        className="p-1 text-zinc-400 hover:text-rose-600 cursor-pointer shrink-0"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>

        {/* AI Maps Grounded Study Advisor */}
        <div className="rounded-[24px] liquid-glass p-5 space-y-4">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-[12px] bg-[#4F46E5]/14 text-[#4F46E5] dark:text-[#A5B4FC] flex items-center justify-center shrink-0">
              <Sparkles className="w-4.5 h-4.5" />
            </div>
            <div>
              <h2 className="font-display text-base font-semibold text-zinc-900 dark:text-zinc-100">
                AI Maps Study Advisor
              </h2>
              <p className="text-xs text-zinc-600 dark:text-zinc-400">
                Ask natural-language location questions grounded in live Google Maps place data.
              </p>
            </div>
          </div>

          <form onSubmit={handleAskAdvisor} className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={advisorPrompt}
              onChange={(e) => setAdvisorPrompt(e.target.value)}
              placeholder="e.g., Best late-night quiet libraries or cafes with outlets near Palo Alto?"
              className="flex-1 px-4 py-2.5 rounded-[14px] liquid-input text-sm text-zinc-900 dark:text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
            />
            <button
              type="submit"
              disabled={advisorLoading || !advisorPrompt.trim()}
              className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-[14px] liquid-btn-primary text-sm font-medium cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              {advisorLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4" />}
              <span>Ask Maps AI</span>
            </button>
          </form>

          {advisorError && (
            <p className="text-sm text-rose-600 dark:text-rose-400">{advisorError}</p>
          )}

          {advisorAnswer && (
            <div className="rounded-[18px] bg-white/55 dark:bg-white/[0.04] border border-white/75 dark:border-white/10 p-4 space-y-3">
              <div className="study-prose text-sm text-zinc-800 dark:text-zinc-200">
                <ReactMarkdown remarkPlugins={[remarkGfm]}>{advisorAnswer}</ReactMarkdown>
              </div>
              {advisorSources.length > 0 && (
                <div className="pt-3 border-t border-zinc-900/[0.07] dark:border-white/[0.08]">
                  <div className="text-xs font-medium text-zinc-500 dark:text-zinc-400 mb-2">
                    Verified Google Maps Places
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {advisorSources.map((src, i) => (
                      <a
                        key={`${src.uri}_${i}`}
                        href={src.uri}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-[11px] bg-white/80 dark:bg-white/[0.08] border border-zinc-200/80 dark:border-white/10 text-xs font-medium text-[#4F46E5] dark:text-[#A5B4FC] hover:underline"
                      >
                        <MapPin className="w-3.5 h-3.5 shrink-0" />
                        <span>{src.title}</span>
                        <ExternalLink className="w-3 h-3 shrink-0" />
                      </a>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
