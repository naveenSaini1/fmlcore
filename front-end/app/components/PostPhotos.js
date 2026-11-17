"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { mediaUrl } from "../../lib/api";

function PhotoViewer({ images, initialIndex, onClose }) {
  const dialog = useRef(null);
  const [position, setPosition] = useState(initialIndex);
  const current = Math.min(position, images.length - 1);

  useEffect(() => {
    const modal = dialog.current;
    const previousOverflow = document.body.style.overflow;
    modal.showModal();
    document.body.style.overflow = "hidden";
    return () => {
      modal.close();
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  function moveBy(offset) {
    setPosition(Math.max(0, Math.min(current + offset, images.length - 1)));
  }

  return createPortal(
    <dialog
      ref={dialog}
      aria-label="Full-screen post photos"
      onClose={event => { if (!event.currentTarget.open) onClose(); }}
      onClick={event => { if (event.target === event.currentTarget) dialog.current.close(); }}
      onKeyDown={event => {
        if (event.key === "ArrowLeft" || event.key === "ArrowRight") {
          event.preventDefault();
          moveBy(event.key === "ArrowLeft" ? -1 : 1);
        }
      }}
      className="fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none border-0 bg-black/95 p-0 text-[#fff] backdrop:bg-black/80 open:flex open:flex-col"
    >
      <div className="flex shrink-0 items-center justify-between gap-4 px-4 py-3">
        <span aria-live="polite" className="text-sm font-bold">Photo {current + 1} of {images.length}</span>
        <button type="button" autoFocus onClick={() => dialog.current.close()} aria-label="Close full-screen photos" className="h-11 min-w-11 cursor-pointer rounded-full border border-[#fff]/40 px-4 text-sm font-bold">Close ✕</button>
      </div>
      <div className="flex min-h-0 flex-1 items-center justify-center px-2" onClick={event => { if (event.target === event.currentTarget) dialog.current.close(); }}>
        <img src={mediaUrl(images[current])} alt={`Post photo ${current + 1} of ${images.length}`} className="max-h-full max-w-full object-contain" />
      </div>
      <div className="flex min-h-16 shrink-0 items-center justify-center gap-6 px-4 py-3">
        {images.length > 1 && <>
          <button type="button" aria-label="Previous full-screen photo" disabled={current === 0} onClick={() => moveBy(-1)} className="min-h-11 cursor-pointer rounded-full border border-[#fff]/40 px-5 font-bold disabled:cursor-default disabled:opacity-30">‹ Previous</button>
          <button type="button" aria-label="Next full-screen photo" disabled={current === images.length - 1} onClick={() => moveBy(1)} className="min-h-11 cursor-pointer rounded-full border border-[#fff]/40 px-5 font-bold disabled:cursor-default disabled:opacity-30">Next ›</button>
        </>}
      </div>
    </dialog>,
    document.body,
  );
}

export default function PostPhotos({ images }) {
  const track = useRef(null);
  const [position, setPosition] = useState(0);
  const [expandedIndex, setExpandedIndex] = useState(null);
  const multiple = images.length > 1;
  const current = Math.min(position, images.length - 1);

  function goTo(index) {
    const viewport = track.current;
    const next = Math.max(0, Math.min(index, images.length - 1));
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    viewport.scrollTo({ left: next * viewport.clientWidth, behavior: reducedMotion ? "instant" : "smooth" });
  }

  return (
    <div aria-label="Post photos" className="post-image mt-4 w-full min-w-0 max-w-md overflow-hidden border-4 border-ink bg-paper">
      <div className="relative">
        <div ref={track} onScroll={event => {
          const viewport = event.currentTarget;
          if (viewport.clientWidth) setPosition(Math.round(viewport.scrollLeft / viewport.clientWidth));
        }} className="flex h-[min(65vw,20rem)] snap-x snap-mandatory overflow-x-auto [scrollbar-width:none] lg:h-[clamp(20rem,27vw,24rem)]">
          {images.map((url, index) => (
            <button type="button" key={`${url}-${index}`} aria-label={`View photo ${index + 1} full screen`} aria-haspopup="dialog" onClick={() => setExpandedIndex(index)} className="flex h-full w-full shrink-0 cursor-zoom-in snap-start items-center justify-center focus-visible:outline-4 focus-visible:-outline-offset-4">
              <img src={mediaUrl(url)} alt={`Post photo ${index + 1}`} loading="lazy" className="h-full w-full object-contain" />
            </button>
          ))}
        </div>
        {multiple && (
          <>
            <span className="pointer-events-none absolute right-2 top-2 rounded-full bg-ink px-2 py-1 text-xs font-bold text-on-ink" aria-live="polite">{current + 1} / {images.length}</span>
            <div className="pointer-events-none absolute inset-x-2 top-1/2 flex -translate-y-1/2 justify-between">
              <button type="button" aria-label="Previous photo" disabled={current === 0} onClick={() => goTo(current - 1)} className="pointer-events-auto h-10 w-10 cursor-pointer rounded-full bg-ink text-xl leading-none text-on-ink disabled:invisible sm:h-11 sm:w-11">‹</button>
              <button type="button" aria-label="Next photo" disabled={current === images.length - 1} onClick={() => goTo(current + 1)} className="pointer-events-auto h-10 w-10 cursor-pointer rounded-full bg-ink text-xl leading-none text-on-ink disabled:invisible sm:h-11 sm:w-11">›</button>
            </div>
          </>
        )}
      </div>
      {expandedIndex !== null && <PhotoViewer images={images} initialIndex={expandedIndex} onClose={() => setExpandedIndex(null)} />}
    </div>
  );
}
