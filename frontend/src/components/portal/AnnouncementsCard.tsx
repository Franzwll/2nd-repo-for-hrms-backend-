import { Megaphone, Plus, Trash2, ChevronRight, CheckCheck } from "lucide-react";
import { useMemo, useState } from "react";

import { AnnouncementDialog } from "@/components/portal/AnnouncementDialog";
import { AnnouncementsModal } from "@/components/portal/AnnouncementsModal";
import { isVisibleTo, usePortalState, type Announcement } from "@/components/portal/portal-state";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { getUser } from "@/lib/auth";
import type { Role } from "@/lib/nav";
import { cn } from "@/lib/utils";

function sortAnnouncementsNewestFirst(items: Announcement[]): Announcement[] {
  return [...items].sort((a, b) => {
    const timeA = Date.parse(a.createdAt);
    const timeB = Date.parse(b.createdAt);
    const validA = !Number.isNaN(timeA);
    const validB = !Number.isNaN(timeB);
    if (validA && validB && timeA !== timeB) {
      return timeB - timeA;
    }
    const numA = Number(a.id);
    const numB = Number(b.id);
    if (!Number.isNaN(numA) && !Number.isNaN(numB) && numA !== numB) {
      return numB - numA;
    }
    return String(b.id).localeCompare(String(a.id));
  });
}

export function AnnouncementsCard({ role, className }: { role: Role; className?: string }) {
  const {
    announcements,
    removeAnnouncement,
    readAnnouncementIds,
    markAnnouncementRead,
    markAnnouncementsRead,
  } = usePortalState();
  const canManage = role === "superadmin" || role === "admin";
  const isFullFeedView = role === "superadmin" || role === "admin";
  const [publishOpen, setPublishOpen] = useState(false);
  const [viewAllOpen, setViewAllOpen] = useState(false);
  const [selectedAnnouncementId, setSelectedAnnouncementId] = useState<string | null>(null);

  const visible = useMemo(() => {
    const matching = announcements.filter((a) => isVisibleTo(a.audience, role));
    return isFullFeedView ? sortAnnouncementsNewestFirst(matching) : matching;
  }, [announcements, role, isFullFeedView]);

  const unread = visible.filter((a) => !readAnnouncementIds.has(String(a.id)));
  const previewItems = visible.slice(0, 3);

  const handleOpenAnnouncement = (id: string) => {
    void markAnnouncementRead(String(id));
    setSelectedAnnouncementId(id);
    setViewAllOpen(true);
  };

  return (
    <Card className={cn("border-border/70 flex flex-col justify-between shadow-xs min-w-0", className)}>
      <CardContent className="p-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <span className="flex h-9 w-9 items-center justify-center text-primary rounded-xl bg-primary/10">
              <Megaphone className="h-4 w-4" />
            </span>
            <div>
              <h2 className="font-display text-xl sm:text-2xl font-semibold flex items-center gap-2">
                Announcements
                {unread.length > 0 && (
                  <Badge
                    variant="outline"
                    className="text-xs bg-gold/15 text-gold-foreground border-gold/40 dark:text-gold"
                  >
                    {unread.length} new
                  </Badge>
                )}
              </h2>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <Button
              size="sm"
              variant="ghost"
              className="shrink-0 h-8 text-xs gap-1"
              onClick={() => void markAnnouncementsRead(visible.map((a) => String(a.id)))}
              disabled={unread.length === 0}
              title="Mark all announcements as read"
            >
              <CheckCheck className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Mark all read</span>
            </Button>
            {canManage && (
              <Button
                size="sm"
                className="shrink-0 h-8 text-xs gap-1"
                onClick={() => setPublishOpen(true)}
                id="publish-announcement-btn"
              >
                <Plus className="h-3.5 w-3.5" />
                Publish
              </Button>
            )}
          </div>
        </div>

        <div className="mt-4 space-y-3">
          {visible.length === 0 && (
            <p className="rounded-lg border border-dashed border-border p-6 text-center text-sm text-muted-foreground">
              No announcements yet.
            </p>
          )}

          {isFullFeedView ? (
            visible.length > 0 && (
              <div className="max-h-[32rem] space-y-3 overflow-y-auto pr-1">
                {visible.map((a) => {
                  const isUnread = !readAnnouncementIds.has(String(a.id));
                  return (
                    <div
                      key={a.id}
                      onClick={() => {
                        if (isUnread) void markAnnouncementRead(String(a.id));
                      }}
                      className="rounded-xl border border-border/70 bg-muted/20 p-4 shadow-2xs transition-colors hover:border-primary/35"
                    >
                      <div className="flex items-start gap-2">
                        {isUnread && (
                          <span
                            className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                            aria-label="Unread announcement"
                          />
                        )}
                        <p className="font-semibold text-sm text-foreground">{a.title}</p>
                        <Badge
                          variant="outline"
                          className="ml-auto shrink-0 text-[0.65rem] bg-primary/5 text-primary border-primary/20"
                        >
                          {a.audience}
                        </Badge>
                        {canManage && (
                          <Button
                            variant="ghost"
                            size="icon"
                            className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
                            aria-label={`Remove announcement ${a.title}`}
                            onClick={(e) => {
                              e.stopPropagation();
                              removeAnnouncement(a.id);
                            }}
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        )}
                      </div>
                      <p className="mt-2 whitespace-pre-line text-xs sm:text-sm leading-relaxed text-foreground/90">
                        {a.body}
                      </p>
                      <div className="mt-2.5 flex items-center justify-between text-[11px] text-muted-foreground">
                        <span>
                          {a.author} · {a.createdAt}
                        </span>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            <>
              {previewItems.map((a) => (
                <div
                  key={a.id}
                  onClick={() => handleOpenAnnouncement(a.id)}
                  className="rounded-xl border border-border/70 bg-muted/20 p-4 hover:border-primary/40 hover:bg-muted/40 transition-all cursor-pointer group shadow-2xs"
                >
                  <div className="flex items-start gap-2">
                    {!readAnnouncementIds.has(String(a.id)) && (
                      <span
                        className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-primary"
                        aria-label="Unread announcement"
                      />
                    )}
                    <p className="font-semibold text-sm text-foreground group-hover:text-primary transition-colors">
                      {a.title}
                    </p>
                    <Badge
                      variant="outline"
                      className="ml-auto shrink-0 text-[0.65rem] bg-primary/5 text-primary border-primary/20"
                    >
                      {a.audience}
                    </Badge>
                    {canManage && (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="h-6 w-6 shrink-0 text-muted-foreground hover:text-destructive"
                        aria-label={`Remove announcement ${a.title}`}
                        onClick={(e) => {
                          e.stopPropagation();
                          removeAnnouncement(a.id);
                        }}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>
                  <p className="mt-1 text-xs text-muted-foreground line-clamp-2 leading-relaxed">
                    {a.body}
                  </p>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-muted-foreground">
                    <span>
                      {a.author} · {a.createdAt}
                    </span>
                    <span className="text-primary font-medium flex items-center opacity-0 group-hover:opacity-100 transition-opacity">
                      Read more <ChevronRight className="h-3 w-3 ml-0.5" />
                    </span>
                  </div>
                </div>
              ))}

              {visible.length > 0 && (
                <Button
                  variant="ghost"
                  size="sm"
                  onClick={() => {
                    setSelectedAnnouncementId(null);
                    setViewAllOpen(true);
                  }}
                  className="w-full text-xs text-primary font-semibold hover:bg-primary/5 mt-2 cursor-pointer"
                >
                  View all {visible.length} announcements →
                </Button>
              )}
            </>
          )}
        </div>
      </CardContent>

      {canManage && (
        <AnnouncementDialog
          open={publishOpen}
          onOpenChange={setPublishOpen}
          author={getUser()?.full_name ?? "System"}
        />
      )}

      {/* View All & Details Modal with Search, Filter & Pagination (Employee preview mode) */}
      {!isFullFeedView && (
        <AnnouncementsModal
          open={viewAllOpen}
          onOpenChange={(isOpen) => {
            setViewAllOpen(isOpen);
            if (!isOpen) setSelectedAnnouncementId(null);
          }}
          initialSelectedId={selectedAnnouncementId}
          role={role}
        />
      )}
    </Card>
  );
}
