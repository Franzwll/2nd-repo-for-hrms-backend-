import { useCallback, useEffect, useMemo, useState } from "react";
import { Archive, Download, FileText, Paperclip, Search, Send, Upload } from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { ListBody } from "@/components/portal/ListBody";
import { ListEmptyState } from "@/components/portal/ListEmptyState";
import { SortHead, useSort } from "@/components/portal/sortable";
import { TableRowsSkeleton } from "@/components/ui/loading-skeletons";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { Textarea } from "@/components/ui/textarea";
import { ermApi, type ApiDocumentRequest } from "@/lib/api";

const statusClass: Record<string, string> = {
  Pending: "border-warning/40 bg-warning/20 text-warning-foreground",
  "Under Review": "border-primary/40 bg-primary/10 text-primary",
  "For Dispatch": "border-primary/40 bg-primary/10 text-primary",
  "With Module": "border-primary/40 bg-primary/10 text-primary",
  "For Release": "border-gold/40 bg-gold-soft text-foreground",
  Approved: "border-success/40 bg-success/10 text-success",
  "For Fulfillment": "border-primary/40 bg-primary/10 text-primary",
  Rejected: "border-destructive/40 bg-destructive/10 text-destructive",
  Completed: "border-success/40 bg-success/10 text-success",
  Cancelled: "border-border bg-muted text-muted-foreground",
};

function formatSize(bytes: number | null | undefined) {
  if (!bytes || bytes <= 0) return "—";
  const units = ["B", "KB", "MB", "GB"];
  let value = bytes;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(value < 10 && i > 0 ? 1 : 0)} ${units[i]}`;
}

/**
 * Employee Records fulfilment inbox for ESS document requests.
 *
 * The employee asks for a document in ESS; it shows up here. Records staff
 * attach the file (fresh upload or an existing archived document) and the
 * request is Completed — closing the ESS <-> ERM loop.
 */
export function DocumentRequestInbox({
  statusFilter = "all",
  onStatusFilterChange,
  onCountsChange,
}: {
  statusFilter?: string;
  onStatusFilterChange?: (status: string) => void;
  onCountsChange?: () => void;
}) {
  const [loading, setLoading] = useState(true);
  const [rows, setRows] = useState<ApiDocumentRequest[]>([]);
  const [search, setSearch] = useState("");

  const [fulfilRow, setFulfilRow] = useState<ApiDocumentRequest | null>(null);
  const [archiveOptions, setArchiveOptions] = useState<
    NonNullable<ApiDocumentRequest["archive_options"]>
  >([]);
  const [source, setSource] = useState<"upload" | "archive">("upload");
  const [file, setFile] = useState<File | null>(null);
  const [documentId, setDocumentId] = useState<string>("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await ermApi.documentRequests();
      setRows(res.requests ?? []);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to load document requests.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return rows.filter((r) => {
      if (statusFilter === "pending") {
        if (!["For Dispatch", "With Module"].includes(r.status)) return false;
      } else if (statusFilter !== "all" && r.status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return [r.employee, r.employeeId, r.type, r.details, r.category]
        .filter(Boolean)
        .some((v) => String(v).toLowerCase().includes(q));
    });
  }, [rows, search, statusFilter]);

  const requestSort = useSort<
    ApiDocumentRequest,
    "request" | "employee" | "document" | "filed" | "status" | "attachment"
  >(filtered, {
    request: (r) => r.id,
    employee: (r) => r.employee,
    document: (r) => r.type,
    filed: (r) => r.filed,
    status: (r) => r.status,
    attachment: (r) => {
      if (r.attachments?.some((a) => a.direction === "hr")) return 2;
      return r.attachments?.length ? 1 : 0;
    },
  });

  const openFulfil = async (row: ApiDocumentRequest) => {
    setFulfilRow(row);
    setSource("upload");
    setFile(null);
    setDocumentId("");
    setNote("");
    setArchiveOptions([]);
    try {
      const res = await ermApi.documentRequest(row.id);
      setArchiveOptions(res.request.archive_options ?? []);
    } catch {
      setArchiveOptions([]);
    }
  };

  const submitFulfil = async () => {
    if (!fulfilRow) return;
    if (source === "upload" && !file) {
      toast.error("Choose a file to attach.");
      return;
    }
    if (source === "archive" && !documentId) {
      toast.error("Select an archived document to attach.");
      return;
    }
    setSaving(true);
    try {
      await ermApi.fulfill(fulfilRow.id, {
        ...(source === "upload" && file ? { file } : {}),
        ...(source === "archive" && documentId ? { document_id: Number(documentId) } : {}),
        ...(note.trim() ? { note: note.trim() } : {}),
      });
      toast.success("Request sent back to ESS Management — it will be released to the employee.");
      setFulfilRow(null);
      await load();
      onCountsChange?.();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to fulfil request.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <>
      <Card className="rounded-xl border-border/60 shadow-[0_1px_2px_rgba(16,24,40,0.04)]">
        <CardContent className="p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 font-display text-base font-bold">
              <Send className="h-4.5 w-4.5 text-primary" />
              Document Requests
            </h2>
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto sm:justify-end">
              <div className="relative min-w-[12rem] flex-1 sm:w-64">
                <Search className="pointer-events-none absolute left-2.5 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
                <Input
                  className="w-full pl-8"
                  placeholder="Search employee or request…"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                />
              </div>
              <Select value={statusFilter} onValueChange={(v) => onStatusFilterChange?.(v)}>
                <SelectTrigger className="w-[calc(50%-0.25rem)] sm:w-44">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="all">All statuses</SelectItem>
                  <SelectItem value="pending">Awaiting ERM action</SelectItem>
                  <SelectItem value="For Dispatch">For Dispatch</SelectItem>
                  <SelectItem value="With Module">With Module</SelectItem>
                  <SelectItem value="For Release">For Release</SelectItem>
                  <SelectItem value="Completed">Completed</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="mt-3 overflow-x-auto">
            <ListBody>
              <Table className="text-xs">
                <TableHeader>
                  <TableRow>
                    <SortHead sortKey="request" sort={requestSort.sort} onSort={requestSort.toggle}>
                      Request
                    </SortHead>
                    <SortHead
                      sortKey="employee"
                      sort={requestSort.sort}
                      onSort={requestSort.toggle}
                    >
                      Employee
                    </SortHead>
                    <SortHead
                      sortKey="document"
                      sort={requestSort.sort}
                      onSort={requestSort.toggle}
                    >
                      Document
                    </SortHead>
                    <SortHead sortKey="filed" sort={requestSort.sort} onSort={requestSort.toggle}>
                      Filed
                    </SortHead>
                    <SortHead sortKey="status" sort={requestSort.sort} onSort={requestSort.toggle}>
                      Status
                    </SortHead>
                    <SortHead
                      sortKey="attachment"
                      sort={requestSort.sort}
                      onSort={requestSort.toggle}
                    >
                      Attachment
                    </SortHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading && <TableRowsSkeleton cols={7} rows={5} />}
                  {!loading &&
                    requestSort.sorted.map((r) => {
                      const hr = r.attachments?.find((a) => a.direction === "hr");
                      const empFiles =
                        r.attachments?.filter((a) => a.direction === "employee") ?? [];
                      return (
                        <TableRow key={r.id}>
                          <TableCell className="font-mono text-xs">{r.id}</TableCell>
                          <TableCell>
                            <div className="text-sm font-medium">{r.employee}</div>
                            <div className="text-xs text-muted-foreground">{r.employeeId}</div>
                          </TableCell>
                          <TableCell>
                            <div className="text-sm">{r.type}</div>
                            {r.details && (
                              <div className="max-w-xs truncate text-xs text-muted-foreground">
                                {r.details}
                              </div>
                            )}
                          </TableCell>
                          <TableCell className="text-xs text-muted-foreground">{r.filed}</TableCell>
                          <TableCell>
                            <Badge variant="outline" className={statusClass[r.status] ?? ""}>
                              {r.status}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            {hr ? (
                              <a
                                href={ermApi.attachmentFileUrl(r.id, hr.id)}
                                target="_blank"
                                rel="noreferrer"
                                className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
                              >
                                <FileText className="h-3.5 w-3.5" />
                                {hr.original_name ?? "Fulfilment file"}
                                <span className="text-muted-foreground">
                                  ({formatSize(hr.file_size_bytes)})
                                </span>
                              </a>
                            ) : empFiles.length > 0 ? (
                              <span className="inline-flex items-center gap-1 text-xs text-muted-foreground">
                                <Paperclip className="h-3.5 w-3.5" /> {empFiles.length} from
                                employee
                              </span>
                            ) : (
                              <span className="text-xs text-muted-foreground">None</span>
                            )}
                          </TableCell>
                          <TableCell className="text-right">
                            {["For Dispatch", "With Module"].includes(r.status) ? (
                              <Button
                                size="sm"
                                variant="outline"
                                onClick={() => void openFulfil(r)}
                              >
                                {hr ? "Replace" : "Send back"}
                              </Button>
                            ) : (
                              <span className="text-xs text-muted-foreground">—</span>
                            )}
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  {!loading && filtered.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} className="py-8">
                        <ListEmptyState placeholder="No document requests found." />
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </ListBody>
          </div>
        </CardContent>
      </Card>

      <Dialog open={!!fulfilRow} onOpenChange={(open) => !open && setFulfilRow(null)}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle className="font-display text-xl">Fulfil {fulfilRow?.id}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="rounded-md border border-border bg-muted/40 p-3 text-sm">
              <div className="font-medium">{fulfilRow?.employee}</div>
              <div className="text-xs text-muted-foreground">
                {fulfilRow?.type} · {fulfilRow?.details}
              </div>
            </div>

            <RadioGroup
              value={source}
              onValueChange={(v) => setSource(v as "upload" | "archive")}
              className="space-y-2"
            >
              <div className="flex items-center gap-2">
                <RadioGroupItem value="upload" id="src-upload" />
                <Label htmlFor="src-upload" className="flex items-center gap-1.5">
                  <Upload className="h-4 w-4" /> Upload a new file
                </Label>
              </div>
              <div className="flex items-center gap-2">
                <RadioGroupItem
                  value="archive"
                  id="src-archive"
                  disabled={archiveOptions.length === 0}
                />
                <Label htmlFor="src-archive" className="flex items-center gap-1.5">
                  <Archive className="h-4 w-4" /> Attach from archive
                  {archiveOptions.length === 0 && (
                    <span className="text-xs text-muted-foreground">(none on file)</span>
                  )}
                </Label>
              </div>
            </RadioGroup>

            {source === "upload" ? (
              <div className="space-y-2">
                <Label htmlFor="fulfil-file">File</Label>
                <Input
                  id="fulfil-file"
                  type="file"
                  accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.heic,.heif"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </div>
            ) : (
              <div className="space-y-2">
                <Label>Archived document</Label>
                <Select value={documentId} onValueChange={setDocumentId}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select a document" />
                  </SelectTrigger>
                  <SelectContent>
                    {archiveOptions.map((d) => (
                      <SelectItem key={d.id} value={String(d.id)}>
                        {d.code} — {d.title} ({d.status})
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
            )}

            <div className="space-y-2">
              <Label htmlFor="fulfil-note">Note to employee (optional)</Label>
              <Textarea
                id="fulfil-note"
                rows={3}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder="Attached your Certificate of Employment as requested."
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setFulfilRow(null)} disabled={saving}>
              Cancel
            </Button>
            <Button onClick={() => void submitFulfil()} disabled={saving}>
              <Download className="mr-2 h-4 w-4" /> Send back to ESS
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
