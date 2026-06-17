import { format } from "date-fns";
import { History, MessageSquare, RefreshCw, Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { OrderNote } from "./types";

interface OrderTimelineProps {
  notes: OrderNote[] | undefined;
  onAddNote: () => void;
}

export function OrderTimeline({ notes, onAddNote }: OrderTimelineProps) {
  const hasNotes = notes && notes.length > 0;

  return (
    <section className="order-detail-timeline" aria-label="Order timeline">
      <div className="order-detail-timeline-header">
        <div className="order-detail-section-label order-detail-section-label--inline">
          <History className="h-4 w-4" aria-hidden />
          Order timeline
        </div>
        <Button
          type="button"
          size="sm"
          variant="outline"
          className="order-detail-add-note-btn"
          onClick={onAddNote}
        >
          <MessageSquare className="h-3.5 w-3.5" aria-hidden />
          Add note
        </Button>
      </div>

      {!hasNotes ? (
        <div className="order-detail-timeline-empty">
          <Sparkles className="h-5 w-5 text-[#a1acb8]" aria-hidden />
          <p>No activity yet</p>
        </div>
      ) : (
        <ol className="order-detail-timeline-list">
          {notes.map((note, index) => {
            const isSystem = note.note_type === "system";
            const author = note.profiles?.full_name || note.profiles?.email || "System";
            const isLast = index === notes.length - 1;

            return (
              <li key={note.id} className="order-detail-timeline-item">
                <div className="order-detail-timeline-rail" aria-hidden>
                  <span
                    className={cn(
                      "order-detail-timeline-dot",
                      isSystem ? "order-detail-timeline-dot--system" : "order-detail-timeline-dot--user",
                    )}
                  />
                  {!isLast && <span className="order-detail-timeline-line" />}
                </div>

                <article className="order-detail-timeline-card">
                  <header className="order-detail-timeline-card-header">
                    <div className="order-detail-timeline-avatar" aria-hidden>
                      {isSystem ? (
                        <RefreshCw className="h-3.5 w-3.5" />
                      ) : (
                        <MessageSquare className="h-3.5 w-3.5" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="order-detail-timeline-meta">
                        <span className="order-detail-timeline-author">{author}</span>
                        <span className="order-detail-timeline-time">
                          {format(new Date(note.created_at), "MMM dd, HH:mm")}
                        </span>
                        <span
                          className={cn(
                            "order-detail-timeline-type",
                            isSystem && "order-detail-timeline-type--system",
                          )}
                        >
                          {note.note_type}
                        </span>
                      </div>
                      <p className="order-detail-timeline-message">{note.message}</p>
                    </div>
                  </header>
                </article>
              </li>
            );
          })}
        </ol>
      )}
    </section>
  );
}
