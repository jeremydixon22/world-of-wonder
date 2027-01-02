import { Clock, ExternalLink, Trash2, X } from "lucide-react";
import { publishedLinksOf, type CreationHistoryItem } from "../lib/history";

interface HistoryDrawerProps {
  open: boolean;
  onClose: () => void;
  items: CreationHistoryItem[];
  onLoadItem: (item: CreationHistoryItem) => void;
  onDeleteItem: (id: string) => void;
  onClearAll: () => void;
}

export function HistoryDrawer({
  open,
  onClose,
  items,
  onLoadItem,
  onDeleteItem,
  onClearAll,
}: HistoryDrawerProps) {
  if (!open) return null;

  return (
    <div className="drawer-backdrop" onClick={onClose}>
      <aside
        className="grownup-drawer"
        onClick={(e) => e.stopPropagation()}
        aria-label="Creation History"
      >
        <div className="drawer-header">
          <div>
            <span className="drawer-eyebrow">Saved Locally on This Device</span>
            <h3>Creation History</h3>
          </div>
          <button
            type="button"
            className="icon-btn-subtle"
            onClick={onClose}
            aria-label="Close Creation History"
          >
            <X size={18} />
          </button>
        </div>

        {items.length === 0 ? (
          <div className="drawer-empty">
            <Clock size={28} />
            <p>
              Story worlds you create will appear here automatically so you can
              reopen, continue, print, or delete them anytime.
            </p>
          </div>
        ) : (
          <div className="drawer-body">
            <div className="history-toolbar">
              <span>
                {items.length} saved{" "}
                {items.length === 1 ? "creation" : "creations"}
              </span>
              <button
                type="button"
                className="text-danger-btn"
                onClick={onClearAll}
              >
                Clear All
              </button>
            </div>

            {items.map((item) => {
              const latest = item.chapters[item.chapters.length - 1];
              const thumb =
                latest?.heroSpriteDataUrl || latest?.stageSnapshotDataUrl;
              const link = publishedLinksOf(item).at(-1);
              return (
                <article key={item.id} className="history-card">
                  {thumb && (
                    <img
                      src={thumb}
                      alt={item.title}
                      className="history-thumb"
                    />
                  )}
                  <div className="history-meta">
                    <h4>{item.title}</h4>
                    <p className="history-prompt">
                      &ldquo;{item.initialPrompt}&rdquo;
                    </p>
                    <div className="history-sub">
                      <span>
                        {item.chapters.length}{" "}
                        {item.chapters.length === 1 ? "chapter" : "chapters"}
                      </span>
                      <span>·</span>
                      <span>
                        {new Date(item.updatedAt).toLocaleDateString()}
                      </span>
                    </div>
                    <div className="history-actions">
                      <button
                        type="button"
                        className="history-open-btn"
                        onClick={() => {
                          onLoadItem(item);
                          onClose();
                        }}
                      >
                        Open on Stage
                      </button>
                      {link && (
                        <a
                          href={link.url}
                          target="_blank"
                          rel="noreferrer"
                          className="history-link-btn"
                        >
                          <ExternalLink size={13} /> KidZone
                        </a>
                      )}
                      <button
                        type="button"
                        className="history-del-btn"
                        onClick={() => onDeleteItem(item.id)}
                        title="Delete from history"
                        aria-label={`Delete ${item.title}`}
                      >
                        <Trash2 size={14} />
                      </button>
                    </div>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </aside>
    </div>
  );
}
