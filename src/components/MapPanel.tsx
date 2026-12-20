import { useMemo } from "react";
import L from "leaflet";
import { MapContainer, Marker, Popup, TileLayer, ZoomControl } from "react-leaflet";
import { MapPin, Package } from "lucide-react";
import type { CollectionPoint, Shelter } from "../types";

type MapPoint = CollectionPoint | Shelter;

function markerIcon(kind: "point" | "shelter") {
  const html = `<span class="pin-wrap pin-${kind}"><span class="pin-core">${kind === "point" ? "•" : "⌂"}</span></span>`;
  return L.divIcon({ className: "blanket-map-icon", html, iconSize: [34, 42], iconAnchor: [17, 38], popupAnchor: [0, -34] });
}

export function MapPanel({ points, shelters, compact = false }: { points: CollectionPoint[]; shelters: Shelter[]; compact?: boolean }) {
  const center = useMemo<[number, number]>(() => [12.9716, 77.625], []);
  return <div className={`map-panel ${compact ? "map-compact" : ""}`}>
    <div className="map-topline"><div><span className="map-live-dot" /> <strong>Local network</strong><span className="map-city">Bengaluru, IN</span></div><button className="map-expand" title="Map shows clearly labelled sample locations"><MapPin size={15} /> Demo map</button></div>
    <MapContainer center={center} zoom={11.5} scrollWheelZoom={false} zoomControl={false} className="leaflet-map">
      <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
      <ZoomControl position="bottomright" />
      {points.map((point) => <Marker key={`point-${point.id}`} position={[Number(point.latitude), Number(point.longitude)]} icon={markerIcon("point")}><Popup><div className="map-popup"><span className="popup-tag popup-point"><Package size={12} /> Collection point</span><strong>{point.name}</strong><span>{point.address}</span>{"availableItems" in point && <small>{point.availableItems ?? 0} items · {point.availableBundles ?? 0} bundles available</small>}</div></Popup></Marker>)}
      {shelters.map((shelter) => <Marker key={`shelter-${shelter.id}`} position={[Number(shelter.latitude), Number(shelter.longitude)]} icon={markerIcon("shelter")}><Popup><div className="map-popup"><span className="popup-tag popup-shelter">Shelter / NGO</span><strong>{shelter.name}</strong><span>{shelter.address}</span><small>{shelter.needs?.filter((need) => need.remaining > 0).length ?? 0} active item needs</small></div></Popup></Marker>)}
    </MapContainer>
    <div className="map-legend"><span><i className="legend-dot point-dot" />Collection points</span><span><i className="legend-dot shelter-dot" />Shelters</span><span><i className="legend-line" />Sample locations</span></div>
  </div>;
}
