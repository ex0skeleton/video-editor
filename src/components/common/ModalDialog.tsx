import React, { useEffect, useRef } from 'react';
import { X } from 'lucide-react';

interface ModalDialogProps {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  width?: string;
  children: React.ReactNode;
}

/**
 * Accessible native <dialog> modal following Modern Web Guidance:
 * - No redundant role="dialog" or aria-modal
 * - Progressive closedby="any" + pointer outside fallback for Safari
 * - Native Esc dismissal & focus restoration
 */
export function ModalDialog({
  open,
  onClose,
  title,
  subtitle,
  width = '680px',
  children,
}: ModalDialogProps) {
  const dialogRef = useRef<HTMLDialogElement | null>(null);
  const titleId = `dlg_title_${title.toLowerCase().replace(/[^a-z0-9]+/g, '_')}`;

  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;

    if (open && !dlg.open) {
      dlg.showModal();
    } else if (!open && dlg.open) {
      dlg.close();
    }
  }, [open]);

  // Fallback light-dismiss for browsers without `closedby`
  useEffect(() => {
    const dlg = dialogRef.current;
    if (!dlg) return;
    if ('closedBy' in HTMLDialogElement.prototype) return;

    let pressedOutside = false;
    const isOutside = (e: PointerEvent) => {
      const r = dlg.getBoundingClientRect();
      return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
    };
    const onDown = (e: PointerEvent) => {
      pressedOutside = isOutside(e);
    };
    const onUp = (e: PointerEvent) => {
      if (pressedOutside && isOutside(e)) {
        dlg.close();
      }
    };
    dlg.addEventListener('pointerdown', onDown);
    dlg.addEventListener('pointerup', onUp);
    return () => {
      dlg.removeEventListener('pointerdown', onDown);
      dlg.removeEventListener('pointerup', onUp);
    };
  }, []);

  return (
    <dialog
      ref={dialogRef}
      className="fc-dialog"
      aria-labelledby={titleId}
      {...({ closedby: 'any' } as Record<string, string>)}
      style={{ inlineSize: `min(94dvw, ${width})` }}
      onClose={() => {
        if (dialogRef.current) dialogRef.current.returnValue = '';
        onClose();
      }}
    >
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          padding: '14px 18px',
          borderBlockEnd: '1px solid var(--border-subtle)',
        }}
      >
        <div>
          <h1 id={titleId} style={{ margin: 0, fontSize: '15px', fontWeight: 600 }}>
            {title}
          </h1>
          {subtitle && (
            <p style={{ margin: '2px 0 0', fontSize: '12px', color: 'var(--text-muted)' }}>
              {subtitle}
            </p>
          )}
        </div>
        <button
          type="button"
          className="btn-icon"
          aria-label={`Close ${title}`}
          onClick={() => dialogRef.current?.close()}
        >
          <X size={16} />
        </button>
      </header>

      <div style={{ padding: '16px 18px', overflowY: 'auto', overscrollBehavior: 'contain' }}>
        {open ? children : null}
      </div>
    </dialog>
  );
}
