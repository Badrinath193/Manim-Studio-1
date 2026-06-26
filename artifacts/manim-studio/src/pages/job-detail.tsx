import { useRoute, Link } from "wouter";
import { format } from "date-fns";
import { ArrowLeft, Clock, Download, FileCode2, Terminal, AlertCircle, PlaySquare, Calendar, Video, Loader2 } from "lucide-react";
import { useGetJob, useGetJobLogs, getGetJobQueryKey } from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { ScrollArea } from "@/components/ui/scroll-area";
import { CodeEditor } from "@/components/code-editor";

const RenderJobStatus = {
  queued: "queued",
  running: "running",
  completed: "completed",
  failed: "failed",
  cancelled: "cancelled",
} as const;

function StatusBadge({ status }: { status: string }) {
  return (
    <span className={cn(
      "text-sm px-3 py-1 rounded-full font-medium capitalize",
      status === RenderJobStatus.completed && "bg-green-500/20 text-green-400",
      status === RenderJobStatus.failed && "bg-red-500/20 text-red-400",
      status === RenderJobStatus.running && "bg-blue-500/20 text-blue-400 animate-pulse",
      status === RenderJobStatus.queued && "bg-yellow-500/20 text-yellow-400",
      status === RenderJobStatus.cancelled && "bg-gray-500/20 text-gray-400"
    )}>
      {status}
    </span>
  );
}

function formatDuration(seconds?: number | null) {
  if (!seconds) return "-";
  const m = Math.floor(seconds / 60);
  const s = Math.floor(seconds % 60);
  if (m > 0) return `${m}m ${s}s`;
  return `${s}s`;
}

function TimelineItem({ 
  label, 
  time, 
  active = false, 
  completed = false,
  failed = false
}: { 
  label: string, 
  time?: string | null, 
  active?: boolean, 
  completed?: boolean,
  failed?: boolean
}) {
  return (
    <div className="flex gap-4">
      <div className="flex flex-col items-center">
        <div className={cn(
          "w-3 h-3 rounded-full shrink-0 z-10",
          failed ? "bg-red-500 ring-4 ring-red-500/20" :
          active ? "bg-blue-500 ring-4 ring-blue-500/20 animate-pulse" :
          completed ? "bg-green-500" :
          "bg-border"
        )} />
        <div className="w-0.5 h-full bg-border -my-1 py-4" />
      </div>
      <div className="pb-6 pt-0.5">
        <p className={cn(
          "text-sm font-medium",
          failed ? "text-red-400" :
          active ? "text-blue-400" :
          completed ? "text-foreground" :
          "text-muted-foreground"
        )}>{label}</p>
        <p className="text-xs text-muted-foreground mt-1">
          {time ? format(new Date(time), "MMM d, HH:mm:ss") : "Pending"}
        </p>
      </div>
    </div>
  );
}

export default function JobDetailPage() {
  const [, params] = useRoute("/history/:jobId");
  const jobId = params?.jobId || "";

  const { data: job, isLoading: jobLoading } = useGetJob(jobId, {
    query: {
      enabled: !!jobId,
      queryKey: getGetJobQueryKey(jobId),
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        if (status === RenderJobStatus.queued || status === RenderJobStatus.running) {
          return 2000;
        }
        return false;
      }
    }
  });

  const { data: logsData } = useGetJobLogs(jobId, {
    query: {
      enabled: !!jobId && !!job && job.status !== RenderJobStatus.queued,
      refetchInterval: () => {
        if (job?.status === RenderJobStatus.running) return 2000;
        return false;
      }
    }
  });

  if (jobLoading) {
    return (
      <div className="p-8 max-w-6xl mx-auto w-full">
        <div className="flex items-center mb-8 gap-4">
          <Skeleton className="w-10 h-10 rounded-full" />
          <div className="space-y-2">
            <Skeleton className="w-48 h-6" />
            <Skeleton className="w-32 h-4" />
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          <div className="lg:col-span-2 space-y-6">
            <Skeleton className="w-full aspect-video rounded-lg" />
            <Skeleton className="w-full h-64 rounded-lg" />
          </div>
          <div className="space-y-6">
            <Skeleton className="w-full h-80 rounded-lg" />
          </div>
        </div>
      </div>
    );
  }

  if (!job) {
    return (
      <div className="flex flex-col items-center justify-center h-full p-8 text-center bg-background">
        <AlertCircle className="w-12 h-12 text-destructive mb-4" />
        <h2 className="text-2xl font-bold mb-2 text-foreground">Job Not Found</h2>
        <p className="text-muted-foreground mb-6">The render job you are looking for does not exist or has been deleted.</p>
        <Link href="/history">
          <Button variant="outline"><ArrowLeft className="w-4 h-4 mr-2" /> Back to History</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-background">
      <header className="h-14 border-b border-border flex items-center px-6 shrink-0 bg-card gap-4 shadow-sm z-10">
        <Link href="/history" className="text-muted-foreground hover:text-foreground transition-colors">
          <ArrowLeft className="w-5 h-5" />
        </Link>
        <div className="h-6 w-px bg-border mx-1" />
        <h1 className="text-lg font-semibold tracking-tight flex items-center gap-3 text-foreground">
          {job.sceneName || "Render Job"}
          <span className="text-sm font-mono text-muted-foreground bg-secondary px-2 py-0.5 rounded-md border border-border">
            {job.id.substring(0, 8)}
          </span>
        </h1>
        <div className="ml-auto flex items-center gap-3">
          <StatusBadge status={job.status} />
        </div>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-6xl mx-auto grid grid-cols-1 lg:grid-cols-12 gap-8">
          
          <div className="lg:col-span-8 flex flex-col gap-6">
            
            <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm flex flex-col">
              <div className="px-4 py-3 border-b border-border bg-muted/20 flex justify-between items-center">
                <h3 className="font-medium flex items-center gap-2 text-foreground">
                  <Video className="w-4 h-4 text-primary" />
                  Output
                </h3>
                {job.status === RenderJobStatus.completed && (
                  <Button size="sm" asChild variant="secondary" className="h-8">
                    <a href={`/api/jobs/${job.id}/download`} download>
                      <Download className="w-3.5 h-3.5 mr-1.5" />
                      Download
                    </a>
                  </Button>
                )}
              </div>
              
              <div className="p-4 bg-black/50 aspect-video flex items-center justify-center relative shadow-inner">
                {job.status === RenderJobStatus.completed && job.videoUrl ? (
                  <video 
                    src={`/api/jobs/${job.id}/video`} 
                    controls 
                    className="w-full h-full object-contain shadow-lg"
                  />
                ) : job.status === RenderJobStatus.failed ? (
                  <div className="text-center">
                    <AlertCircle className="w-10 h-10 text-destructive mx-auto mb-3" />
                    <p className="text-destructive font-medium">Render Failed</p>
                    <p className="text-sm text-destructive-foreground/70 mt-1 max-w-md mx-auto">
                      {job.errorMessage || "An unknown error occurred."}
                    </p>
                  </div>
                ) : (
                  <div className="text-center text-muted-foreground flex flex-col items-center">
                    {job.status === RenderJobStatus.running ? (
                      <Loader2 className="w-10 h-10 text-primary animate-spin mb-4" />
                    ) : (
                      <Clock className="w-10 h-10 mb-4 opacity-50" />
                    )}
                    <p className="font-medium text-lg capitalize">{job.status}...</p>
                    {job.progress != null && job.status === RenderJobStatus.running && (
                      <div className="w-64 mt-4 text-left">
                        <div className="flex justify-between text-xs mb-1">
                          <span>Progress</span>
                          <span>{Math.round(job.progress)}%</span>
                        </div>
                        <div className="h-2 w-full bg-secondary rounded-full overflow-hidden">
                          <div className="h-full bg-primary transition-all duration-300" style={{ width: `${job.progress}%` }} />
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm flex flex-col">
              <div className="px-4 py-3 border-b border-border bg-muted/20">
                <h3 className="font-medium flex items-center gap-2 text-foreground">
                  <FileCode2 className="w-4 h-4 text-primary" />
                  Source Code
                </h3>
              </div>
              <div className="h-[400px]">
                <CodeEditor value={job.code || ""} onChange={() => {}} readOnly />
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm flex flex-col mb-8">
              <div className="px-4 py-3 border-b border-border bg-muted/20">
                <h3 className="font-medium flex items-center gap-2 text-foreground">
                  <Terminal className="w-4 h-4 text-primary" />
                  Render Logs
                </h3>
              </div>
              <div className="h-[300px] bg-[#0a0a0a] shadow-inner">
                <ScrollArea className="h-full w-full">
                  <pre className="p-4 text-xs font-mono text-gray-300 whitespace-pre-wrap">
                    {logsData?.logs || "No logs available."}
                  </pre>
                </ScrollArea>
              </div>
            </div>
            
          </div>

          <div className="lg:col-span-4 flex flex-col gap-6">
            
            <div className="bg-card border border-border rounded-lg p-5 shadow-sm space-y-6">
              <h3 className="font-semibold text-lg pb-4 border-b border-border text-foreground">Job Details</h3>
              
              <div className="space-y-4">
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-muted-foreground flex items-center gap-2">
                    <Calendar className="w-4 h-4" /> Created
                  </span>
                  <span className="font-medium text-foreground">{format(new Date(job.createdAt), "PPpp")}</span>
                </div>
                
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-muted-foreground flex items-center gap-2">
                    <Clock className="w-4 h-4" /> Duration
                  </span>
                  <span className="font-medium text-foreground">{formatDuration(job.duration)}</span>
                </div>
                
                <div className="flex flex-col gap-1">
                  <span className="text-sm text-muted-foreground flex items-center gap-2">
                    <Video className="w-4 h-4" /> Quality
                  </span>
                  <Badge variant="outline" className="w-fit mt-1 border-border">{job.quality || "Unknown"}</Badge>
                </div>

                <div className="flex flex-col gap-1">
                  <span className="text-sm text-muted-foreground flex items-center gap-2">
                    <PlaySquare className="w-4 h-4" /> Scene Name
                  </span>
                  <span className="font-medium font-mono text-sm text-foreground">{job.sceneName || "All Scenes"}</span>
                </div>
              </div>
            </div>

            <div className="bg-card border border-border rounded-lg p-5 shadow-sm">
              <h3 className="font-semibold text-lg pb-4 border-b border-border mb-6 text-foreground">Timeline</h3>
              
              <div className="ml-2">
                <TimelineItem 
                  label="Queued" 
                  time={job.createdAt} 
                  completed={!!job.createdAt}
                />
                
                <TimelineItem 
                  label="Started" 
                  time={job.startedAt} 
                  completed={!!job.startedAt}
                  active={job.status === RenderJobStatus.running}
                />
                
                <TimelineItem 
                  label={job.status === RenderJobStatus.failed ? "Failed" : job.status === RenderJobStatus.cancelled ? "Cancelled" : "Completed"} 
                  time={job.completedAt} 
                  completed={job.status === RenderJobStatus.completed}
                  failed={job.status === RenderJobStatus.failed}
                />
              </div>
            </div>
            
          </div>
        </div>
      </div>
    </div>
  );
}
