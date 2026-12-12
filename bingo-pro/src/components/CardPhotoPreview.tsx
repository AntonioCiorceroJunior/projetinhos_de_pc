import React, { useRef, useState } from 'react';

export interface PhotoArea {
  x: number;
  y: number;
  width: number;
  height: number;
}

type Point = { x: number; y: number };

interface CardPhotoPreviewProps {
  src: string;
  imageRef: React.RefObject<HTMLImageElement | null>;
  selecting: boolean;
  onSelect: (area: PhotoArea) => void;
}

export function CardPhotoPreview({ src, imageRef, selecting, onSelect }: CardPhotoPreviewProps) {
  const startRef = useRef<Point | null>(null);
  const [selection, setSelection] = useState<PhotoArea | null>(null);

  const coordinates = (event: React.PointerEvent<HTMLDivElement>): Point | null => {
    const image = imageRef.current;
    if (!image?.naturalWidth) return null;
    const display = image.getBoundingClientRect();
    const scale = Math.min(display.width / image.naturalWidth, display.height / image.naturalHeight);
    const width = image.naturalWidth * scale;
    const height = image.naturalHeight * scale;
    const x = (event.clientX - display.left - (display.width - width) / 2) / width;
    const y = (event.clientY - display.top - (display.height - height) / 2) / height;
    return { x: Math.max(0, Math.min(1, x)), y: Math.max(0, Math.min(1, y)) };
  };

  const getArea = (event: React.PointerEvent<HTMLDivElement>): PhotoArea | null => {
    const start = startRef.current;
    const end = coordinates(event);
    if (!start || !end) return null;
    return {
      x: Math.min(start.x, end.x),
      y: Math.min(start.y, end.y),
      width: Math.abs(start.x - end.x),
      height: Math.abs(start.y - end.y),
    };
  };

  const image = imageRef.current;
  const displayWidth = image?.clientWidth ?? 0;
  const displayHeight = image?.clientHeight ?? 0;
  const scale = image?.naturalWidth
    ? Math.min(displayWidth / image.naturalWidth, displayHeight / image.naturalHeight)
    : 0;
  const width = (image?.naturalWidth ?? 0) * scale;
  const height = (image?.naturalHeight ?? 0) * scale;

  return (
    <div
      className={`scanner-photo ${selecting ? 'is-selecting' : ''}`}
      onPointerDown={(event) => {
        if (!selecting || !event.isPrimary || event.button !== 0) return;
        startRef.current = coordinates(event);
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (selecting && event.isPrimary) setSelection(getArea(event));
      }}
      onPointerUp={(event) => {
        if (!event.isPrimary) return;
        const area = getArea(event);
        startRef.current = null;
        setSelection(null);
        if (selecting && area && area.width >= 0.035 && area.height >= 0.035) onSelect(area);
      }}
      onPointerCancel={() => {
        startRef.current = null;
        setSelection(null);
      }}
    >
      <img ref={imageRef} src={src} alt="Imagem capturada da cartela" className="scanner-photo-preview" draggable={false} />
      {selecting && selection && (
        <div
          className="scanner-crop-selection"
          style={{
            left: (displayWidth - width) / 2 + selection.x * width,
            top: (displayHeight - height) / 2 + selection.y * height,
            width: selection.width * width,
            height: selection.height * height,
          }}
        />
      )}
    </div>
  );
}
