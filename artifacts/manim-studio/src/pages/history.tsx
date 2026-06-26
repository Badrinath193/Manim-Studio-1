import { useState } from "react";
import { Link } from "wouter";
import { format } from "date-fns";
import { useQueryClient } from "@tanstack/react-query";
import { Trash2, Video, ChevronDown, ChevronRight, Download, Activity, AlertCircle, Clock, ChevronRightIcon } from "lucide-react";
import { useGetStats, useListJobs, useDeleteJob, getListJobsQueryKey, getGetStatsQueryKey } from "@workspace/api-client-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "@/hooks/use-toast";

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
      "text-xs px-2 py-0.5 rounded-full font-medium capitalize whitespace-nowrap",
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

export default function HistoryPage() {
  const { data: stats, isLoading: statsLoading } = useGetStats();
  const { data: jobs, isLoading: jobsLoading } = useListJobs();
  const deleteMutation = useDeleteJob();
  const queryClient = useQueryClient();
  
  const [expandedJob, setExpandedJob] = useState<string | null>(null);

  const handleDelete = async (e: React.MouseEvent, jobId: string) => {
    e.stopPropagation();
    try {
      await deleteMutation.mutateAsync({ jobId });
      queryClient.invalidateQueries({ queryKey: getListJobsQueryKey() });
      queryClient.invalidateQueries({ queryKey: getGetStatsQueryKey() });
      toast({ title: "Job deleted" });
    } catch {
      toast({ title: "Failed to delete job", variant: "destructive" });
    }
  };

  return (
    <div className="flex flex-col h-full w-full overflow-hidden bg-background">
      <header className="h-14 border-b border-border flex items-center px-6 shrink-0 bg-card">
        <h1 className="text-lg font-semibold tracking-tight">Render History</h1>
      </header>

      <div className="flex-1 overflow-y-auto p-6">
        <div className="max-w-5xl mx-auto space-y-8">
          
          <div className="grid grid-cols-2 md:grid-cols-6 gap-4">
            <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-center shadow-sm">
              <span className="text-muted-foreground text-xs font-medium uppercase tracking-wider mb-1">Total</span>
              <span className="text-2xl font-bold">{statsLoading ? <Skeleton className="h-8 w-12" /> : stats?.total || 0}</span>
            </div>
            <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-center shadow-sm">
              <span className="text-green-500 text-xs font-medium uppercase tracking-wider mb-1">Completed</span>
              <span className="text-2xl font-bold text-green-400">{statsLoading ? <Skeleton className="h-8 w-12" /> : stats?.completed || 0}</span>
            </div>
            <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-center shadow-sm">
              <span className="text-red-500 text-xs font-medium uppercase tracking-wider mb-1">Failed</span>
              <span className="text-2xl font-bold text-red-400">{statsLoading ? <Skeleton className="h-8 w-12" /> : stats?.failed || 0}</span>
            </div>
            <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-center shadow-sm">
              <span className="text-blue-500 text-xs font-medium uppercase tracking-wider mb-1">Running</span>
              <span className="text-2xl font-bold text-blue-400">{statsLoading ? <Skeleton className="h-8 w-12" /> : stats?.running || 0}</span>
            </div>
            <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-center shadow-sm">
              <span className="text-yellow-500 text-xs font-medium uppercase tracking-wider mb-1">Queued</span>
              <span className="text-2xl font-bold text-yellow-400">{statsLoading ? <Skeleton className="h-8 w-12" /> : stats?.queued || 0}</span>
            </div>
            <div className="bg-card border border-border rounded-lg p-4 flex flex-col justify-center shadow-sm">
              <span className="text-gray-500 text-xs font-medium uppercase tracking-wider mb-1">Cancelled</span>
              <span className="text-2xl font-bold text-gray-400">{statsLoading ? <Skeleton className="h-8 w-12" /> : stats?.cancelled || 0}</span>
            </div>
          </div>

          <div className="bg-card border border-border rounded-lg overflow-hidden shadow-sm">
            {jobsLoading ? (
              <div className="p-8 flex justify-center">
                <Activity className="w-8 h-8 text-primary animate-spin" />
              </div>
            ) : !jobs || jobs.length === 0 ? (
              <div className="p-12 flex flex-col items-center justify-center text-center">
                <div className="w-16 h-16 rounded-full bg-secondary flex items-center justify-center mb-4">
                  <Video className="w-8 h-8 text-muted-foreground" />
                </div>
                <h3 className="text-lg font-semibold mb-1">No render jobs yet</h3>
                <p className="text-sm text-muted-foreground max-w-sm mb-6">
                  You haven't submitted any Manim code for rendering. Go to the Studio to create your first animation.
                </p>
                <Link href="/" className="inline-flex items-center justify-center px-4 py-2 bg-primary text-primary-foreground font-medium rounded-md hover:bg-primary/90 transition-colors">
                  Open Studio
                </Link>
              </div>
            ) : (
              <div className="divide-y divide-border">
                {jobs.map((job) => (
                  <div key={job.id} className="group flex flex-col">
                    <div 
                      className="flex items-center p-4 hover:bg-secondary/50 cursor-pointer transition-colors"
                      onClick={() => setExpandedJob(expandedJob === job.id ? null : job.id)}
                    >
                      <div className="mr-3 text-muted-foreground">
                        {expandedJob === job.id ? <ChevronDown className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
                      </div>
                      
                      <div className="flex-1 min-w-0 grid grid-cols-12 gap-4 items-center">
                        <div className="col-span-5 md:col-span-4 flex flex-col pr-2">
                          <span className="font-semibold truncate text-foreground">
                            {job.sceneName || "All Scenes"}
                          </span>
                          <span className="text-xs text-muted-foreground font-mono truncate">
                            {job.id.substring(0, 8)}...
                          </span>
                        </div>
                        
                        <div className="col-span-3 md:col-span-2">
                          <StatusBadge status={job.status} />
                        </div>
                        
                        <div className="col-span-4 md:col-span-2 hidden md:flex items-center text-sm text-muted-foreground">
                          <Badge variant="outline" className="bg-background">{job.quality}</Badge>
                        </div>
                        
                        <div className="col-span-4 md:col-span-2 flex items-center text-sm text-muted-foreground">
                          <Clock className="w-3.5 h-3.5 mr-1.5" />
                          {formatDuration(job.duration)}
                        </div>
                        
                        <div className="col-span-4 md:col-span-2 flex items-center text-sm text-muted-foreground truncate">
                          {format(new Date(job.createdAt), "MMM d, HH:mm")}
                        </div>
                      </div>
                      
                      <div className="ml-4 flex items-center gap-2">
                        <Link href={`/history/${job.id}`} onClick={e => e.stopPropagation()}>
                          <Button variant="ghost" size="icon" className="w-8 h-8 opacity-0 group-hover:opacity-100 transition-opacity" title="View details">
                            <ChevronRightIcon className="w-4 h-4" />
                          </Button>
                        </Link>
                        <Button 
                          variant="ghost" 
                          size="icon" 
                          className="w-8 h-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10 opacity-0 group-hover:opacity-100 transition-opacity"
                          onClick={(e) => handleDelete(e, job.id)}
                          title="Delete job"
                        >
                          <Trash2 className="w-4 h-4" />
                        </Button>
                      </div>
                    </div>
                    
                    {expandedJob === job.id && (
                      <div className="p-6 bg-secondary/20 border-t border-border/50 animate-in slide-in-from-top-2 duration-200">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                          
                          <div className="space-y-4">
                            <h4 className="text-sm font-semibold flex items-center gap-2 text-foreground">Output</h4>
                            
                            {job.status === RenderJobStatus.completed && job.videoUrl ? (
                              <div className="space-y-3">
                                <div className="rounded-md overflow-hidden bg-black border border-border aspect-video shadow-md flex items-center justify-center">
                                  <video 
                                    src={`/api/jobs/${job.id}/video`} 
                                    controls 
                                    className="w-full h-full object-contain"
                                    preload="metadata"
                                  />
                                </div>
                                <Button asChild variant="outline" className="w-full">
                                  <a href={`/api/jobs/${job.id}/download`} download>
                                    <Download className="w-4 h-4 mr-2" />
                                    Download Video
                                  </a>
                                </Button>
                              </div>
                            ) : job.status === RenderJobStatus.failed ? (
                              <div className="rounded-md bg-destructive/10 border border-destructive/20 p-4 flex flex-col gap-2 h-[200px]">
                                <div className="flex items-center gap-2 text-destructive font-semibold">
                                  <AlertCircle className="w-5 h-5" />
                                  Render Failed
                                </div>
                                <p className="text-sm text-destructive-foreground/80 break-words flex-1 overflow-y-auto font-mono">
                                  {job.errorMessage || "Unknown error occurred during rendering."}
                                </p>
                              </div>
                            ) : (
                              <div className="rounded-md bg-card border border-border p-8 flex flex-col items-center justify-center h-[200px] text-muted-foreground">
                                <Activity className="w-8 h-8 mb-3 animate-pulse opacity-50" />
                                <p className="text-sm font-medium">Job is {job.status}</p>
                                {job.progress != null && (
                                  <div className="w-48 mt-4 space-y-1">
                                    <div className="h-1.5 w-full bg-secondary rounded-full overflow-hidden">
                                      <div className="h-full bg-primary transition-all" style={{ width: `${job.progress}%` }} />
                                    </div>
                                    <p className="text-xs text-center">{Math.round(job.progress)}%</p>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                          
                          <div className="space-y-4">
                            <div className="flex items-center justify-between">
                              <h4 className="text-sm font-semibold text-foreground">Source Code</h4>
                              <Link href={`/history/${job.id}`} className="text-xs text-primary hover:underline flex items-center">
                                View Full Details
                              </Link>
                            </div>
                            
                            <div className="rounded-md bg-[#0a0a0a] border border-border overflow-hidden h-[200px] relative shadow-inner">
                              <pre className="p-4 text-xs font-mono text-gray-300 overflow-auto h-full w-full">
                                {job.code || "No code available."}
                              </pre>
                            </div>
                          </div>
                          
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          
        </div>
      </div>
    </div>
  );
}
