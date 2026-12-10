import React, { useEffect, useRef, useState } from 'react';

interface AutoIframeProps {
  src: string;
  title: string;
  minHeight?: number;
}

export const AutoIframe: React.FC<AutoIframeProps> = ({ src, title, minHeight = 900 }) => {
  const ref = useRef<HTMLIFrameElement | null>(null);
  const [height, setHeight] = useState<number>(minHeight);

  useEffect(() => {
    let ro: ResizeObserver | null = null;
    let iv: number | null = null;

    const syncHeight = () => {
      try {
        const doc = ref.current?.contentDocument;
        if (!doc) return;
        const h = Math.max(
          doc.body?.scrollHeight || 0,
          doc.documentElement?.scrollHeight || 0
        );
        if (h > 200) setHeight(h + 24);
      } catch {
        // ignore cross-origin
      }
    };

    const onLoad = () => {
      syncHeight();
      try {
        const doc = ref.current?.contentDocument;
        if (doc?.body && typeof ResizeObserver !== 'undefined') {
          ro = new ResizeObserver(() => syncHeight());
          ro.observe(doc.body);
        }
      } catch {
        // ignore
      }
      iv = window.setInterval(syncHeight, 600);
      window.setTimeout(() => {
        if (iv) window.clearInterval(iv);
      }, 6000);
    };

    const el = ref.current;
    if (el) {
      el.addEventListener('load', onLoad);
    }
    return () => {
      if (el) el.removeEventListener('load', onLoad);
      if (ro) ro.disconnect();
      if (iv) window.clearInterval(iv);
    };
  }, [src]);

  return (
    <iframe
      ref={ref}
      src={src}
      title={title}
      style={{
        width: '100%',
        height: `${height}px`,
        border: 'none',
        display: 'block',
        background: 'transparent',
      }}
    />
  );
};
