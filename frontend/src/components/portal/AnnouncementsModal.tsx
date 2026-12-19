import { useState, useMemo, useEffect } from "react";
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Megaphone,
  Search,
  Filter,
  X,
  ChevronLeft,
  ChevronRight,
  Calendar,
  User,
  Trash2,
  Sparkles,
  ArrowUpDown,
  CheckCheck,
} from "lucide-react";
import type { Announcement, Audience } from "@/components/portal/portal-state";
import { isVisibleTo, usePortalState } from "@/components/portal/portal-state";
import type { Role } from "@/lib/nav";

interface AnnouncementsModalProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialSelectedId?: string | null;
  role: Role;
}

const ITEMS_PER_PAGE = 4;

export function AnnouncementsModal({
  open,
  onOpenChange,
  initialSelectedId,
  role,
}: AnnouncementsModalProps) {
  const {
    announcements,
    removeAnnouncement,
    readAnnouncementIds,
    markAnnouncementRead,
    markAnnouncementsRead,
  } = usePortalState();
  const canManage = role === "superadmin";

  const [search, setSearch] = useState("");
  const [selectedAudience, setSelectedAudience] = useState<string>("All");
  const [sortOrder, setSortOrder] = useState<"newest" | "oldest">("newest");
  const [currentPage, setCurrentPage] = useState(1);
  const [highlightedId, setHighlightedId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);

  // 1. Role visibility filter
  const visibleToRole = useMemo(() => {
    return announcements.filter((a) => isVisibleTo(a.audience, role));
  }, [announcements, role]);

  // Seen announcements drop out of the header/notification numbers.
  const unreadToRole = useMemo(() => {
    return visibleToRole.filter((a) => !readAnnouncementIds.has(String(a.id)));
  }, [visibleToRole, readAnnouncementIds]);

  // 2. Search and Audience filter
  const filtered = useMemo(() => {
    return visibleToRole.filter((a) => {
      const matchSearch =
        !search.trim() ||
        a.title.toLowerCase().includes(search.toLowerCase()) ||
        a.body.toLowerCase().includes(search.toLowerCase()) ||
        a.author.toLowerCase().includes(search.toLowerCase());

      // "All" audience announcements are visible to every audience filter
      const matchAudience =
        selectedAudience === "All" ||
        a.audience === "All" ||
        a.audience.toLowerCase() === selectedAudience.toLowerCase();

      return matchSearch && matchAudience;
    }).sort((a, b) => {
      if (sortOrder === "newest") {
        return (b.id > a.id ? 1 : -1);
      }
      return (a.id > b.id ? 1 : -1);
    });
  }, [visibleToRole, search, selectedAudience, sortOrder]);

  // Navigate to the page containing the selected announcement on open
  useEffect(() => {
    if (open && initialSelectedId) {
      setHighlightedId(initialSelectedId);
      const index = filtered.findIndex((item) => item.id === initialSelectedId);
      if (index !== -1) {
        const targetPage = Math.floor(index / ITEMS_PER_PAGE) + 1;
        setCurrentPage(targetPage);
      }
    } else if (!open) {
      setHighlightedId(null);
    }
  }, [open, initialSelectedId, filtered]);

  // 3. Pagination calculations
  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const startIndex = (currentPage - 1) * ITEMS_PER_PAGE;
  const paginatedItems = filtered.slice(startIndex, startIndex + ITEMS_PER_PAGE);

  // Reset to page 1 on search / filter change
  const handleSearchChange = (val: string) => {
    setSearch(val);
    setCurrentPage(1);
  };

  const handleAudienceChange = (val: string) => {
    setSelectedAudience(val);
    setCurrentPage(1);
  };

  /**
   * The one announcement the caller asked to open, when it is visible to this
   * role. Opening a specific post shows ONLY that post â€” the full list stays
   * behind it rather than scrolling the selected row into view, because a
   * scrolled list still shows every other announcement beside the one the
   * user actually clicked.
   */
  const selected = useMemo(() => {
    if (!initialSelectedId) return null;
    return visibleToRole.find((a) => a.id === initialSelectedId) ?? null;
  }, [visibleToRole, initialSelectedId]);

  // Opening a post counts as seeing it — its number leaves the bell/card.
  useEffect(() => {
    if (open && selected?.id) void markAnnouncementRead(String(selected.id));
  }, [open, selected?.id, markAnnouncementRead]);

  /** Single-post view is a mode, so "Back to all" leaves it without closing. */
  const [singleView, setSingleView] = useState(false);

  useEffect(() => {
    setSingleView(Boolean(initialSelectedId));
  }, [initialSelectedId]);

  /* Single post: the caller opened one specific announcement, so only that
     one is rendered. The browsable list is one click away behind "All". */
  if (singleView && selected) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-2xl w-[95vw] max-h-[85vh] p-0 gap-0 overflow-hidden bg-background border-border/80 shadow-2xl flex flex-col rounded-2xl">
          <div className="flex items-start gap-3 px-6 py-4 border-b border-border/70 bg-muted/20">
            <Button
              variant="outline"
              size="sm"
              className="shrink-0 gap-1"
              onClick={() => setSingleView(false)}
            >
              <ChevronLeft className="h-3.5 w-3.5" /> All
            </Button>

            <div className="h-9 w-9 shrink-0 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Megaphone className="h-5 w-5" />
            </div>

            <div className="min-w-0 flex-1">
              <DialogTitle className="font-display text-lg font-semibold leading-snug">
                {selected.title}
              </DialogTitle>
              <p className="text-xs text-muted-foreground">Single announcement</p>
            </div>
          </div>

          <div className="flex-1 overflow-y-auto p-6">
            <article className="space-y-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                <span className="flex items-center gap-1 font-medium text-foreground">
                  <User className="h-3.5 w-3.5 text-primary" /> {selected.author}
                </span>
                <span>&middot;</span>
                <span className="flex items-center gap-1">
                  <Calendar className="h-3.5 w-3.5" /> {selected.createdAt}
                </span>
                <Badge
                  variant="outline"
                  className={`text-[10px] font-semibold px-2 py-0.5 ${
                    selected.audience === "All"
                      ? "bg-primary/10 text-primary border-primary/20"
                      : selected.audience === "Employee"
                        ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 dark:bg-emerald-400/10 dark:text-emerald-400 dark:border-emerald-400/20"
                        : "bg-purple-500/10 text-purple-600 border-purple-500/30 dark:bg-purple-400/10 dark:text-purple-400 dark:border-purple-400/20"
                  }`}
                >
                  {selected.audience}
                </Badge>
              </div>

              <p className="text-sm leading-relaxed whitespace-pre-line text-foreground">
                {selected.body}
              </p>
            </article>
          </div>

          <div className="px-6 py-3.5 border-t border-border/70 bg-card/60 flex flex-col sm:flex-row items-center justify-between gap-3">
            {canManage ? (
              <Button
                variant="ghost"
                size="sm"
                className="text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                onClick={() => {
                  removeAnnouncement(selected.id);
                  onOpenChange(false);
                }}
              >
                <Trash2 className="h-3.5 w-3.5" /> Delete announcement
              </Button>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-2">
              <Button variant="outline" size="sm" onClick={() => setSingleView(false)}>
                All announcements
              </Button>
              <Button size="sm" onClick={() => onOpenChange(false)}>
                Close
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-3xl w-[95vw] max-h-[85vh] p-0 gap-0 overflow-hidden bg-background border-border/80 shadow-2xl flex flex-col rounded-2xl">
        {/* Header */}
        <div className="flex items-center justify-between px-6 py-4 border-b border-border/70 bg-muted/20">
          <div className="flex items-center gap-3">
            <div className="h-9 w-9 rounded-xl bg-primary/10 text-primary flex items-center justify-center">
              <Megaphone className="h-5 w-5" />
            </div>
            <div>
              <DialogTitle className="font-display text-xl font-semibold flex items-center gap-2">
                Company Announcements
                {unreadToRole.length > 0 && (
                  <Badge variant="outline" className="bg-primary/10 text-primary border-primary/20 text-xs font-semibold">
                    {unreadToRole.length} new
                  </Badge>
                )}
              </DialogTitle>
              <p className="text-xs text-muted-foreground">
                Official updates and bulletins from Oxford Suites Makati HR.
              </p>
            </div>
          </div>

          <Button
            variant="ghost"
            size="sm"
            className="shrink-0 gap-1.5 text-xs"
            onClick={() => void markAnnouncementsRead(visibleToRole.map((a) => String(a.id)))}
            disabled={unreadToRole.length === 0}
            title="Mark all announcements as read"
          >
            <CheckCheck className="h-3.5 w-3.5" />
            <span className="hidden sm:inline">Mark all read</span>
          </Button>
        </div>

        {/* Filter & Search Bar Controls */}
        <div className="p-4 sm:p-5 border-b border-border/60 bg-card space-y-3 shrink-0">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
            {/* Search input */}
            <div className="relative flex-1">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search announcements by title, keyword, or author..."
                value={search}
                onChange={(e) => handleSearchChange(e.target.value)}
                className="pl-9 pr-8 text-xs sm:text-sm h-9 rounded-xl"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => handleSearchChange("")}
                  className="absolute right-2.5 top-2.5 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-4 w-4" />
                </button>
              )}
            </div>

            {/* Audience Filter Select */}
            <div className="flex items-center gap-2">
              <Select value={selectedAudience} onValueChange={handleAudienceChange}>
                <SelectTrigger className="w-[140px] sm:w-[155px] h-9 text-xs rounded-xl">
                  <Filter className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                  <SelectValue placeholder="Audience" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="All">All Audiences</SelectItem>
                  <SelectItem value="Employee">Employees</SelectItem>
                  <SelectItem value="Admin">Admins</SelectItem>
                  <SelectItem value="Super Admin">Super Admins</SelectItem>
                </SelectContent>
              </Select>

              {/* Sort Order Select */}
              <Select value={sortOrder} onValueChange={(v: "newest" | "oldest") => setSortOrder(v)}>
                <SelectTrigger className="w-[130px] h-9 text-xs rounded-xl">
                  <ArrowUpDown className="mr-1.5 h-3.5 w-3.5 text-muted-foreground" />
                  <SelectValue placeholder="Sort" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="newest">Newest First</SelectItem>
                  <SelectItem value="oldest">Oldest First</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
        </div>

        {/* Announcement List Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-3.5 min-h-[260px]">
          {paginatedItems.length === 0 ? (
            <div className="py-12 text-center space-y-3">
              <div className="h-12 w-12 rounded-full bg-muted/60 text-muted-foreground mx-auto flex items-center justify-center">
                <Megaphone className="h-6 w-6" />
              </div>
              <p className="font-semibold text-sm text-foreground">No announcements found</p>
              <p className="text-xs text-muted-foreground max-w-sm mx-auto">
                No matching announcements found for your current search or filter criteria.
              </p>
              {(search || selectedAudience !== "All") && (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setSelectedAudience("All");
                  }}
                  className="text-xs mt-2"
                >
                  Clear filters
                </Button>
              )}
            </div>
          ) : (
            paginatedItems.map((a) => {
              const isHighlighted = highlightedId === a.id;
              const isFocused = focusedId === a.id;
              return (
                <div
                  key={a.id}
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    void markAnnouncementRead(String(a.id));
                    setFocusedId(isFocused ? null : a.id);
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      void markAnnouncementRead(String(a.id));
                      setFocusedId(isFocused ? null : a.id);
                    }
                  }}
                  className={`rounded-2xl border p-4 sm:p-5 shadow-xs transition-all space-y-2.5 group cursor-pointer ${
                    isHighlighted
                      ? "border-primary ring-2 ring-primary/30 bg-primary/5 shadow-md"
                      : isFocused
                        ? "border-primary/60 bg-primary/5 shadow-md"
                        : "border-border/80 bg-card hover:border-primary/40 hover:bg-muted/10"
                  }`}
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="space-y-1 min-w-0">
                      <div className="flex items-center gap-2">
                        <h3 className="font-display text-base font-bold text-foreground leading-snug group-hover:text-primary transition-colors">
                          {a.title}
                        </h3>
                        {isHighlighted && (
                          <Badge variant="outline" className="bg-primary-strong text-primary-foreground text-[10px] px-1.5 py-0">
                            Selected
                          </Badge>
                        )}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                        <span className="flex items-center gap-1 font-medium text-foreground">
                          <User className="h-3.5 w-3.5 text-primary" /> {a.author}
                        </span>
                        <span>·</span>
                        <span className="flex items-center gap-1">
                          <Calendar className="h-3.5 w-3.5" /> {a.createdAt}
                        </span>
                        <span className="ml-1 text-primary font-medium opacity-0 group-hover:opacity-100 transition-opacity">
                          {isFocused ? "Hide details" : "View details"} →
                        </span>
                      </div>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <Badge
                        variant="outline"
                        className={`text-[10px] font-semibold px-2 py-0.5 ${
                          a.audience === "All"
                            ? "bg-primary/10 text-primary border-primary/20"
                            : a.audience === "Employee"
                            ? "bg-emerald-500/10 text-emerald-600 border-emerald-500/30 dark:bg-emerald-400/10 dark:text-emerald-400 dark:border-emerald-400/20"
                            : "bg-purple-500/10 text-purple-600 border-purple-500/30 dark:bg-purple-400/10 dark:text-purple-400 dark:border-purple-400/20"
                        }`}
                      >
                        {a.audience}
                      </Badge>
                      {canManage && (
                        <Button
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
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
                  </div>

                  <p
                    className={`text-xs sm:text-sm text-muted-foreground leading-relaxed whitespace-pre-line border-t border-border/40 pt-2.5 ${
                      isFocused ? "" : "line-clamp-3"
                    }`}
                  >
                    {a.body}
                  </p>
                  {isFocused && (
                    <div className="flex flex-wrap items-center gap-2 pt-1 text-[11px] text-muted-foreground">
                      <span className="flex items-center gap-1">
                        <Sparkles className="h-3.5 w-3.5 text-primary" /> Full post shown
                      </span>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>

        {/* Footer & Pagination Controls */}
        <div className="px-6 py-3.5 border-t border-border/70 bg-card/60 backdrop-blur-md flex flex-col sm:flex-row items-center justify-between gap-3 shrink-0">
          <p className="text-xs text-muted-foreground">
            Showing <span className="font-semibold text-foreground">{filtered.length > 0 ? startIndex + 1 : 0}</span> to{" "}
            <span className="font-semibold text-foreground">{Math.min(startIndex + ITEMS_PER_PAGE, filtered.length)}</span> of{" "}
            <span className="font-semibold text-foreground">{filtered.length}</span> announcements
          </p>

          {totalPages > 1 && (
            <div className="flex items-center gap-1.5">
              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg"
                disabled={currentPage === 1}
                onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                aria-label="Previous Page"
              >
                <ChevronLeft className="h-4 w-4" />
              </Button>

              <div className="flex items-center gap-1">
                {Array.from({ length: totalPages }, (_, i) => i + 1).map((pageNum) => (
                  <Button
                    key={pageNum}
                    variant={pageNum === currentPage ? "default" : "outline"}
                    size="sm"
                    className={`h-8 w-8 p-0 text-xs rounded-lg ${pageNum === currentPage ? "font-bold shadow-xs" : ""}`}
                    onClick={() => setCurrentPage(pageNum)}
                  >
                    {pageNum}
                  </Button>
                ))}
              </div>

              <Button
                variant="outline"
                size="icon"
                className="h-8 w-8 rounded-lg"
                disabled={currentPage === totalPages}
                onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                aria-label="Next Page"
              >
                <ChevronRight className="h-4 w-4" />
              </Button>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
