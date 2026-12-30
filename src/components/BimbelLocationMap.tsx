import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  APIProvider,
  APILoadingStatus,
  AdvancedMarker,
  InfoWindow,
  Map as GoogleMap,
  MapMouseEvent,
  Pin,
  useAdvancedMarkerRef,
  useApiLoadingStatus,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import {
  ExternalLink,
  Loader2,
  MapPin,
  Navigation,
  Search,
} from 'lucide-react';

export interface LatLngPoint {
  lat: number;
  lng: number;
}

export interface MapBranchLocation {
  id: string;
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  isPrimary?: boolean;
  operatingHours?: string;
  phone?: string;
}

interface BimbelLocationMapProps {
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  mapsUrl?: string;
  locations?: MapBranchLocation[];
  activeLocationId?: string;
  onSelectMarker?: (id: string) => void;
  visitorCoords?: LatLngPoint | null;
  editable?: boolean;
  onSelectLocation?: (coords: {
    lat: number;
    lng: number;
    formattedAddress?: string;
  }) => void;
  isDark?: boolean;
  heightClass?: string;
}

function isQuotaOrAuthError(err: unknown): boolean {
  const text = String(err ?? '');
  return (
    text.includes('429') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('QuotaExceeded')
  );
}

type PlacesLibrary = NonNullable<ReturnType<typeof useMapsLibrary<'places'>>>;
type SuggestionItem = Awaited<
  ReturnType<PlacesLibrary['AutocompleteSuggestion']['fetchAutocompleteSuggestions']>
>['suggestions'][number];
type SessionToken = InstanceType<PlacesLibrary['AutocompleteSessionToken']>;

const MapCameraSync: React.FC<{
  latitude: number;
  longitude: number;
  visitorCoords?: LatLngPoint | null;
}> = ({ latitude, longitude, visitorCoords }) => {
  const map = useMap();
  const coreLib = useMapsLibrary('core');

  useEffect(() => {
    if (!map) return;
    if (visitorCoords && coreLib?.LatLngBounds) {
      const bounds = new coreLib.LatLngBounds();
      bounds.extend({ lat: latitude, lng: longitude });
      bounds.extend(visitorCoords);
      map.fitBounds(bounds, 56);
    } else {
      map.panTo({ lat: latitude, lng: longitude });
    }
  }, [map, coreLib, latitude, longitude, visitorCoords]);

  return null;
};

interface AdminPlaceSearchProps {
  onPickPlace: (coords: {
    lat: number;
    lng: number;
    formattedAddress?: string;
  }) => void;
}

const AdminPlaceSearch: React.FC<AdminPlaceSearchProps> = ({ onPickPlace }) => {
  const placesLib = useMapsLibrary('places');
  const [queryText, setQueryText] = useState('');
  const [suggestions, setSuggestions] = useState<SuggestionItem[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const sessionTokenRef = useRef<SessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);

  useEffect(() => {
    if (!placesLib) return;
    const trimmed = queryText.trim();
    if (trimmed.length < 3) {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setSearchError(null);
      setSearching(false);
      return;
    }

    if (lastFetchedKeyRef.current === trimmed) return;

    let cancelled = false;
    const timer = window.setTimeout(async () => {
      if (cancelled) return;
      lastFetchedKeyRef.current = trimmed;
      try {
        setSearching(true);
        setSearchError(null);
        if (!sessionTokenRef.current) {
          sessionTokenRef.current = new placesLib.AutocompleteSessionToken();
        }
        const res =
          await placesLib.AutocompleteSuggestion.fetchAutocompleteSuggestions({
            input: trimmed,
            region: 'ID',
            language: 'id',
            sessionToken: sessionTokenRef.current,
          });
        if (cancelled) return;
        setSuggestions(res.suggestions || []);
      } catch (err) {
        if (cancelled) return;
        if (isQuotaOrAuthError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        setSearchError(
          'Pencarian alamat sementara tidak tersedia. Anda dapat langsung klik pada peta.'
        );
        setSuggestions([]);
      } finally {
        if (!cancelled) {
          setSearching(false);
        }
      }
    }, 350);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [placesLib, queryText]);

  const handleChooseSuggestion = async (suggestion: SuggestionItem) => {
    if (!suggestion.placePrediction) return;
    try {
      const place = suggestion.placePrediction.toPlace();
      await place.fetchFields({
        fields: ['location', 'formattedAddress', 'displayName'],
      });
      if (place.location) {
        onPickPlace({
          lat: Number(place.location.lat().toFixed(6)),
          lng: Number(place.location.lng().toFixed(6)),
          formattedAddress: place.formattedAddress || undefined,
        });
      }
      setQueryText('');
      setSuggestions([]);
      lastFetchedKeyRef.current = null;
      sessionTokenRef.current = null;
    } catch (err) {
      if (isQuotaOrAuthError(err)) {
        window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
      }
      setSearchError('Gagal memuat detail lokasi terpilih.');
    }
  };

  return (
    <div className="relative">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={queryText}
          onChange={(e) => setQueryText(e.target.value)}
          placeholder="Cari nama jalan atau lokasi via Google Places..."
          className="w-full pl-9 pr-9 py-2 text-xs sm:text-sm bg-white dark:bg-slate-800 border border-slate-300 dark:border-slate-700 text-slate-900 dark:text-slate-100 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
        />
        {searching && (
          <Loader2 className="w-3.5 h-3.5 text-[#0F4C81] animate-spin absolute right-3 top-1/2 -translate-y-1/2" />
        )}
      </div>

      {searchError && (
        <p className="text-xs text-amber-700 dark:text-amber-400 mt-1">
          {searchError}
        </p>
      )}

      {suggestions.length > 0 && (
        <ul className="mt-1.5 max-h-48 overflow-y-auto bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded-lg shadow-lg divide-y divide-slate-100 dark:divide-slate-800 z-20 relative">
          {suggestions.map((item, idx) => {
            const label = item.placePrediction?.text?.text;
            if (!label) return null;
            return (
              <li key={idx}>
                <button
                  type="button"
                  onClick={() => void handleChooseSuggestion(item)}
                  className="w-full text-left px-3 py-2 text-xs text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 flex items-start gap-2"
                >
                  <MapPin className="w-3.5 h-3.5 text-[#0F4C81] dark:text-sky-400 shrink-0 mt-0.5" />
                  <span>{label}</span>
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
};

const FallbackLocationCard: React.FC<{
  name: string;
  address: string;
  latitude: number;
  longitude: number;
  mapsUrl?: string;
  heightClass: string;
  reason?: string;
}> = ({ name, address, latitude, longitude, mapsUrl, heightClass, reason }) => {
  const safeDirectUrl =
    mapsUrl && /^https?:\/\//i.test(mapsUrl.trim()) ? mapsUrl.trim() : '';
  const resolvedMapsUrl =
    safeDirectUrl ||
    `https://www.google.com/maps/search/?api=1&query=${latitude},${longitude}`;
  return (
    <div
      className={`${heightClass} rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 p-6 flex flex-col items-center justify-center text-center gap-3`}
    >
      <div className="w-11 h-11 rounded-full bg-[#0F4C81]/10 dark:bg-sky-500/15 flex items-center justify-center">
        <MapPin className="w-5 h-5 text-[#0F4C81] dark:text-sky-400" />
      </div>
      <div className="max-w-md space-y-1">
        <p className="font-display text-sm font-bold text-slate-900 dark:text-slate-100">
          {name}
        </p>
        <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
          {address}
        </p>
        <p className="text-xs font-mono tabular-nums text-slate-500 dark:text-slate-400">
          GPS: {latitude.toFixed(6)}, {longitude.toFixed(6)}
        </p>
        {reason && (
          <p className="text-[11px] text-amber-700 dark:text-amber-400 pt-1">
            {reason}
          </p>
        )}
      </div>
      <a
        href={resolvedMapsUrl}
        target="_blank"
        rel="noopener noreferrer"
        className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold bg-[#0F4C81] text-white rounded-lg hover:bg-[#0c3d68] transition-colors"
      >
        <Navigation className="w-3.5 h-3.5" />
        <span>Buka Titik di Google Maps</span>
        <ExternalLink className="w-3 h-3" />
      </a>
    </div>
  );
};

const MapViewportInner: React.FC<BimbelLocationMapProps> = ({
  name,
  address,
  latitude,
  longitude,
  locations,
  activeLocationId,
  onSelectMarker,
  visitorCoords,
  editable = false,
  onSelectLocation,
  isDark = false,
  heightClass = 'h-[340px] sm:h-[380px]',
}) => {
  const status = useApiLoadingStatus();
  const [markerRef, marker] = useAdvancedMarkerRef();
  const [infoOpen, setInfoOpen] = useState(true);

  useEffect(() => {
    if (status === APILoadingStatus.AUTH_FAILURE) {
      window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
    }
  }, [status]);

  useEffect(() => {
    setInfoOpen(true);
  }, [activeLocationId, latitude, longitude]);

  const handleMapClick = useCallback(
    (ev: MapMouseEvent) => {
      if (!editable || !onSelectLocation || !ev.detail.latLng) return;
      onSelectLocation({
        lat: Number(ev.detail.latLng.lat.toFixed(6)),
        lng: Number(ev.detail.latLng.lng.toFixed(6)),
      });
    },
    [editable, onSelectLocation]
  );

  const markerList: MapBranchLocation[] =
    !editable && locations && locations.length > 0
      ? locations
      : [
          {
            id: activeLocationId || 'primary',
            name,
            address,
            latitude,
            longitude,
            isPrimary: true,
          },
        ];

  const activeMarkerLoc =
    markerList.find((loc) => loc.id === activeLocationId) || markerList[0];

  if (
    status === APILoadingStatus.FAILED ||
    status === APILoadingStatus.AUTH_FAILURE
  ) {
    return (
      <FallbackLocationCard
        name={activeMarkerLoc.name}
        address={activeMarkerLoc.address}
        latitude={activeMarkerLoc.latitude}
        longitude={activeMarkerLoc.longitude}
        heightClass={heightClass}
        reason="Peta interaktif sedang tidak dapat dimuat. Gunakan koordinat GPS atau buka langsung di Google Maps."
      />
    );
  }

  return (
    <div className="space-y-3">
      {editable && onSelectLocation && (
        <AdminPlaceSearch onPickPlace={onSelectLocation} />
      )}

      <div
        className={`w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 relative`}
      >
        <GoogleMap
          mapId="DEMO_MAP_ID"
          defaultCenter={{ lat: latitude, lng: longitude }}
          defaultZoom={14}
          gestureHandling="cooperative"
          colorScheme={isDark ? 'DARK' : 'LIGHT'}
          internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
          onClick={handleMapClick}
          style={{ width: '100%', height: '100%' }}
        >
          <MapCameraSync
            latitude={activeMarkerLoc.latitude}
            longitude={activeMarkerLoc.longitude}
            visitorCoords={visitorCoords}
          />

          {editable ? (
            <AdvancedMarker
              ref={markerRef}
              position={{ lat: latitude, lng: longitude }}
              title={name}
              draggable
              onClick={() => setInfoOpen((prev) => !prev)}
              onDragEnd={(ev) => {
                if (!onSelectLocation || !ev.latLng) return;
                onSelectLocation({
                  lat: Number(ev.latLng.lat().toFixed(6)),
                  lng: Number(ev.latLng.lng().toFixed(6)),
                });
              }}
            >
              <Pin
                background="#0F4C81"
                borderColor="#093154"
                glyphColor="#FFFFFF"
                scale={1.15}
              />
            </AdvancedMarker>
          ) : (
            markerList.map((loc) => {
              const isSelected = loc.id === activeMarkerLoc.id;
              return (
                <AdvancedMarker
                  key={loc.id}
                  position={{ lat: loc.latitude, lng: loc.longitude }}
                  title={loc.name}
                  zIndex={isSelected ? 20 : 10}
                  onClick={() => {
                    onSelectMarker?.(loc.id);
                    setInfoOpen(true);
                  }}
                >
                  <Pin
                    background={isSelected ? '#0F4C81' : '#0284C7'}
                    borderColor={isSelected ? '#093154' : '#0369A1'}
                    glyphColor="#FFFFFF"
                    scale={isSelected ? 1.2 : 0.95}
                  />
                </AdvancedMarker>
              );
            })
          )}

          {visitorCoords && (
            <AdvancedMarker
              position={visitorCoords}
              title="Lokasi GPS Anda Saat Ini"
            >
              <Pin
                background="#0D9488"
                borderColor="#0F766E"
                glyphColor="#FFFFFF"
                scale={1}
              />
            </AdvancedMarker>
          )}

          {infoOpen && !editable && (
            <InfoWindow
              position={{
                lat: activeMarkerLoc.latitude,
                lng: activeMarkerLoc.longitude,
              }}
              pixelOffset={[0, -38]}
              maxWidth={260}
              onCloseClick={() => setInfoOpen(false)}
            >
              <div className="text-slate-900 py-0.5 space-y-1">
                <p className="text-[10px] font-bold uppercase tracking-wider text-[#0F4C81]">
                  {activeMarkerLoc.isPrimary ? 'Sekretariat Pusat' : 'Cabang Bimbel'}
                </p>
                <p className="font-bold text-xs leading-snug">
                  {activeMarkerLoc.name}
                </p>
                <p className="text-[11px] text-slate-600 leading-snug">
                  {activeMarkerLoc.address}
                </p>
                <p className="text-[10px] font-mono text-slate-500">
                  {activeMarkerLoc.latitude.toFixed(6)},{' '}
                  {activeMarkerLoc.longitude.toFixed(6)}
                </p>
              </div>
            </InfoWindow>
          )}

          {infoOpen && marker && editable && (
            <InfoWindow
              anchor={marker}
              maxWidth={240}
              onCloseClick={() => setInfoOpen(false)}
            >
              <div className="text-slate-900 py-0.5">
                <p className="font-bold text-xs">{name}</p>
              </div>
            </InfoWindow>
          )}
        </GoogleMap>
      </div>
    </div>
  );
};

export const BimbelLocationMap: React.FC<BimbelLocationMapProps> = (props) => {
  const buildTimeKey =
    (import.meta.env.VITE_GOOGLE_MAPS_API_KEY as string | undefined)?.trim() || '';
  const [runtimeKey, setRuntimeKey] = useState<string>(buildTimeKey);
  const [resolvingKey, setResolvingKey] = useState<boolean>(!buildTimeKey);
  const heightClass = props.heightClass || 'h-[340px] sm:h-[380px]';

  useEffect(() => {
    if (buildTimeKey) {
      setRuntimeKey(buildTimeKey);
      setResolvingKey(false);
      return;
    }
    let cancelled = false;
    fetch('/api/public/maps-config')
      .then((res) => (res.ok ? res.json() : null))
      .then((data: { apiKey?: string | null } | null) => {
        if (cancelled) return;
        const serverKey = typeof data?.apiKey === 'string' ? data.apiKey.trim() : '';
        if (serverKey) {
          setRuntimeKey(serverKey);
        }
      })
      .catch(() => {
        // Fallback card handles missing key cleanly
      })
      .finally(() => {
        if (!cancelled) {
          setResolvingKey(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [buildTimeKey]);

  if (resolvingKey) {
    return (
      <div
        className={`${heightClass} rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800/80 p-6 flex flex-col items-center justify-center text-center gap-2`}
      >
        <Loader2 className="w-5 h-5 text-[#0F4C81] dark:text-sky-400 animate-spin" />
        <p className="text-xs text-slate-600 dark:text-slate-300">
          Memuat peta lokasi Google Maps...
        </p>
      </div>
    );
  }

  if (!runtimeKey) {
    return (
      <FallbackLocationCard
        name={props.name}
        address={props.address}
        latitude={props.latitude}
        longitude={props.longitude}
        mapsUrl={props.mapsUrl}
        heightClass={heightClass}
        reason="Kunci Google Maps API belum aktif di environment."
      />
    );
  }

  return (
    <APIProvider
      apiKey={runtimeKey}
      language="id"
      region="ID"
      libraries={['marker']}
    >
      <MapViewportInner {...props} heightClass={heightClass} />
    </APIProvider>
  );
};
