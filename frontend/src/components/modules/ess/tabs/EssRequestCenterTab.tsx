import { useState, useMemo, useEffect } from "react";
import {
  Send,
  Search,
  ArrowUpDown,
  Plus,
  Filter,
  Clock,
  FileText,
  Paperclip,
  CheckCircle2,
} from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { TablePagination } from "@/components/ui/table-pagination";
import { TableRowsSkeleton } from "@/components/ui/loading-skeletons";
import { usePagination } from "@/hooks/usePagination";
import { EssStatusBadge } from "@/components/modules/ess/shared/EssStatusBadge";
import { requestCategories } from "@/data/ess";
import {
  RequestTimelineModal,
  type RequestItem,
} from "@/components/modules/ess/modals/RequestTimelineModal";
import { essApi, type ApiEssRequestItem } from "@/lib/api";
import { toast } from "sonner";

export function EssRequestCenterTab() {
  const [categoriesList, setCategoriesList] = useState(requestCategories);
  const [category, setCategory] = useState(requestCategories[0]?.name || "Leaves & Time Off");
  const [requestType, setRequestType] = useState(
    requestCategories[0]?.types[0] || "Vacation Leave",
  );
  const [dateFrom, setDateFrom] = useState("");
  const [dateTo, setDateTo] = useState("");
  const [reason, setReason] = useState("");
  const [attachments, setAttachments] = useState<File[]>([]);

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [requestsList, setRequestsList] = useState<ApiEssRequestItem[]>([]);

  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState("all");
  const [selectedRequest, setSelectedRequest] = useState<RequestItem | null>(null);
  const [timelineOpen, setTimelineOpen] = useState(false);

  // Load database categories
  useEffect(() => {
    essApi
      .getCategories()
      .then((res) => {
        if (res?.categories?.length) {
          const mapped = res.categories.map((c) => {
            const defaultMatch = requestCategories.find(
              (rc) => rc.name.toLowerCase() === c.name.toLowerCase(),
            );
            return {
              name: c.name,
              types: defaultMatch?.types || [c.name],
            };
          });
          setCategoriesList(mapped);
        }
      })
      .catch(() => {});
  }, []);

  const loadRequests = async () => {
    try {
      setLoading(true);
      const res = await essApi.myRequests({
        status: statusFilter !== "all" ? statusFilter : undefined,
        search: search || undefined,
      });
      setRequestsList(res.requests || []);
    } catch (err: any) {
      toast.error(err.message || "Failed to load requests.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadRequests();
  }, [statusFilter]);

  const filteredRequests = useMemo(() => {
    return requestsList.filter((r) => {
      if (statusFilter !== "all" && r.status !== statusFilter) return false;
      if (
        search &&
        !`${r.type} ${r.category} ${r.id} ${r.status}`.toLowerCase().includes(search.toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [requestsList, search, statusFilter]);

  const reqPage = usePagination(filteredRequests);

  const handleSubmitRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      setSubmitting(true);
      const catCode = category.toLowerCase().replace(/[^a-z0-9]/g, "_");
      const form = new FormData();
      form.append("category_code", catCode);
      form.append("category_name", category);
      form.append("request_type", requestType || `${category} Request`);
      if (dateFrom) form.append("date_from", dateFrom);
      if (dateTo) form.append("date_to", dateTo);
      form.append("details", reason || "General request submitted via ESS.");
      attachments.forEach((file) => form.append("attachments[]", file));

      await essApi.createRequest(form);

      toast.success(`Request submitted to HR Administration.`);
      setReason("");
      setDateFrom("");
      setDateTo("");
      setAttachments([]);
      loadRequests();
    } catch (err: any) {
      toast.error(err.message || "Failed to submit request.");
    } finally {
      setSubmitting(false);
    }
  };

  const handleRowClick = (r: ApiEssRequestItem) => {
    setSelectedRequest({
      id: r.id,
      type: r.type,
      category: r.category,
      date: r.filed,
      status: r.status,
      assignedTo: r.assignedTo || r.assigned_to || "HR Administration",
      details: r.details,
      note: r.review_note ?? r.note ?? null,
      ...(r.db_id != null ? { dbId: r.db_id } : {}),
      ...(r.attachments ? { attachments: r.attachments } : {}),
      ...(r.has_fulfillment != null ? { has_fulfillment: r.has_fulfillment } : {}),
      ...(r.module ? { module: r.module } : {}),
      ...(r.module_label ? { moduleLabel: r.module_label } : {}),
      ...(r.module_note ? { moduleNote: r.module_note } : {}),
      ...(r.timeline ? { timeline: r.timeline } : {}),
    });
    setTimelineOpen(true);
  };

  return (
    <div className="space-y-6">
      {/* Central Requests Tracker */}
      <Card className="border-border/70 shadow-xs">
        <CardHeader className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between pb-3">
          <div>
            <CardTitle className="font-display text-xl font-semibold flex items-center gap-2">
              <Clock className="h-5 w-5 text-primary" />
              All Filed Requests Tracker
            </CardTitle>
            <p className="text-xs text-muted-foreground">
              Click any record to inspect live multi-stage review audit trail.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Search request ID or type..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-8 h-9 w-[180px]"
              />
            </div>
            <Select value={statusFilter} onValueChange={setStatusFilter}>
              <SelectTrigger className="h-9 w-[130px]">
                <SelectValue placeholder="Status" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all">All Statuses</SelectItem>
                <SelectItem value="Pending">Pending</SelectItem>
                <SelectItem value="Under Review">Under Review</SelectItem>
                <SelectItem value="For Dispatch">For Dispatch</SelectItem>
                <SelectItem value="With Module">With Module</SelectItem>
                <SelectItem value="For Release">For Release</SelectItem>
                <SelectItem value="Completed">Completed</SelectItem>
                <SelectItem value="Rejected">Rejected</SelectItem>
                <SelectItem value="Returned for Clarification">Returned</SelectItem>
                <SelectItem value="Cancelled">Cancelled</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </CardHeader>
        <CardContent>
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Request ID</TableHead>
                    <TableHead>Request Type</TableHead>
                    <TableHead>Category</TableHead>
                    <TableHead>Date Filed</TableHead>
                    <TableHead>Assigned Officer</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead className="text-right">Action</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {loading ? (
                    <TableRowsSkeleton cols={7} rows={5} />
                  ) : reqPage.pageItems.length === 0 ? (
                    <TableRow>
                      <TableCell colSpan={7} className="h-24 text-center text-muted-foreground">
                        No requests found matching criteria.
                      </TableCell>
                    </TableRow>
                  ) : (
                    reqPage.pageItems.map((r) => (
                      <TableRow
                        key={r.id}
                        className="cursor-pointer hover:bg-muted/50 transition-colors"
                        onClick={() => handleRowClick(r)}
                      >
                        <TableCell className="text-xs font-mono font-medium text-foreground">
                          {r.id}
                        </TableCell>
                        <TableCell className="text-xs font-semibold">{r.type}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {r.category}
                        </TableCell>
                        <TableCell className="text-xs text-muted-foreground">{r.filed}</TableCell>
                        <TableCell className="text-xs text-muted-foreground">
                          {r.assignedTo || r.assigned_to || "HR Admin"}
                        </TableCell>
                        <TableCell>
                          <EssStatusBadge status={r.status} />
                        </TableCell>
                        <TableCell className="text-right py-1">
                          <Button
                            variant="ghost"
                            size="sm"
                            className="h-6 px-2 text-xs text-primary"
                          >
                            Timeline →
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))
                  )}
                </TableBody>
              </Table>
              <TablePagination
                page={reqPage.page}
                pageCount={reqPage.pageCount}
                from={reqPage.from}
                to={reqPage.to}
                total={reqPage.total}
                label="requests"
                onPageChange={reqPage.setPage}
              />
        </CardContent>
      </Card>

      {/* Submit General Request Form */}
      <Card className="border-border/70 shadow-xs">
        <CardHeader>
          <CardTitle className="font-display text-xl font-semibold flex items-center gap-2">
            <Plus className="h-5 w-5 text-primary" />
            Submit General Self-Service Request
          </CardTitle>
          <p className="text-xs text-muted-foreground">
            File miscellaneous inquiries, personal data updates, loans, or reimbursements.
          </p>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmitRequest} className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Request Category</Label>
                <Select
                  value={category}
                  onValueChange={(val) => {
                    setCategory(val);
                    const found = categoriesList.find((c) => c.name === val);
                    if (found && found.types.length > 0) setRequestType(found.types[0] || "");
                  }}
                >
                  <SelectTrigger>
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {categoriesList.map((c) => (
                      <SelectItem key={c.name} value={c.name}>
                        {c.name}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Specific Request Type</Label>
                <Select value={requestType} onValueChange={setRequestType}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select type" />
                  </SelectTrigger>
                  <SelectContent>
                    {(categoriesList.find((c) => c.name === category)?.types ?? []).map((t) => (
                      <SelectItem key={t} value={t}>
                        {t}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Effective Date (From)</Label>
                <Input type="date" value={dateFrom} onChange={(e) => setDateFrom(e.target.value)} />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-semibold">Effective Date (To)</Label>
                <Input type="date" value={dateTo} onChange={(e) => setDateTo(e.target.value)} />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs font-semibold">Details / Request Justification</Label>
              <Textarea
                rows={3}
                placeholder="Provide detailed description for HR review..."
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <Label className="flex items-center gap-1.5 text-xs font-semibold">
                <Paperclip className="h-3.5 w-3.5" /> Supporting documents (optional)
              </Label>
              <Input
                type="file"
                multiple
                accept=".pdf,.png,.jpg,.jpeg,.doc,.docx,.heic,.heif"
                onChange={(e) => setAttachments(Array.from(e.target.files ?? []))}
              />
              <p className="text-[11px] text-muted-foreground">
                Up to 5 files, 10 MB each (PDF, image, DOC/DOCX).
              </p>
            </div>

            <Button type="submit" disabled={submitting} className="gap-1.5">
              <Send className="h-4 w-4" /> {submitting ? "Submitting..." : "Submit Request to HR"}
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Timeline Modal */}
      <RequestTimelineModal
        open={timelineOpen}
        onOpenChange={setTimelineOpen}
        request={selectedRequest}
        onUpdated={loadRequests}
      />
    </div>
  );
}
