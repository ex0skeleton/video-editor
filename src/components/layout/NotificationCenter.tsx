import React from 'react';
import { AlertCircle, CheckCircle2, Info, Loader2, RefreshCw, AlertTriangle, X } from 'lucide-react';
import { useEditorStore } from '../../core/state/useEditorStore';

/**
 * Highlighted floating toast center for lazy asset/model loading progress,
 * completion feedback, and actionable failure alerts.
 */
export function NotificationCenter() {
  const { notifications, dismissNotification } = useEditorStore();

  if (notifications.length === 0) return null;

  return (
    <aside
      className="notification-stack"
      aria-live="polite"
      aria-label="System notifications and asset loading status"
    >
      {notifications.map((n) => {
        const icon =
          n.type === 'loading' ? (
            <Loader2 size={16} color="#38bdf8" style={{ animation: 'spin 1s linear infinite', flexShrink: 0 }} />
          ) : n.type === 'success' ? (
            <CheckCircle2 size={16} color="#34d399" style={{ flexShrink: 0 }} />
          ) : n.type === 'warning' ? (
            <AlertTriangle size={16} color="#fbbf24" style={{ flexShrink: 0 }} />
          ) : n.type === 'error' ? (
            <AlertCircle size={16} color="#f87171" style={{ flexShrink: 0 }} />
          ) : (
            <Info size={16} color="#38bdf8" style={{ flexShrink: 0 }} />
          );

        return (
          <div
            key={n.id}
            className={`notification-toast is-${n.type}`}
            role={n.type === 'error' ? 'alert' : 'status'}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
              <div style={{ marginTop: '2px' }}>{icon}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={{ fontWeight: 600, fontSize: '12.5px', color: 'var(--text-primary)' }}>
                  {n.title}
                </div>
                {n.detail && (
                  <div style={{ fontSize: '11.5px', color: 'var(--text-secondary)', marginTop: '2px', wordBreak: 'break-word' }}>
                    {n.detail}
                  </div>
                )}
              </div>
              <button
                type="button"
                className="btn-icon"
                style={{ inlineSize: '22px', blockSize: '22px' }}
                aria-label="Dismiss notification"
                onClick={() => dismissNotification(n.id)}
              >
                <X size={13} />
              </button>
            </div>

            {typeof n.progress === 'number' && (
              <div
                style={{
                  blockSize: '4px',
                  borderRadius: '999px',
                  background: 'rgba(255,255,255,0.1)',
                  overflow: 'hidden',
                }}
              >
                <div
                  style={{
                    inlineSize: `${Math.max(4, Math.min(100, n.progress))}%`,
                    blockSize: '100%',
                    background: 'linear-gradient(90deg, #0ea5e9, #38bdf8)',
                    transition: 'width 0.18s ease',
                  }}
                />
              </div>
            )}

            {n.type === 'error' && n.retryAction && (
              <div style={{ display: 'flex', justifyContent: 'flex-end', marginTop: '2px' }}>
                <button
                  type="button"
                  className="btn"
                  style={{ padding: '4px 10px', fontSize: '11.5px' }}
                  onClick={() => {
                    dismissNotification(n.id);
                    n.retryAction?.();
                  }}
                >
                  <RefreshCw size={12} />
                  Retry
                </button>
              </div>
            )}
          </div>
        );
      })}
      <style>{`@keyframes spin { from { transform: rotate(0deg); } to { transform: rotate(360deg); } }`}</style>
    </aside>
  );
}
