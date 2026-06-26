import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Play, Check, X, Loader2, Download, AlertCircle } from "lucide-react";
import { useSubmitRender, useValidateCode, useGetJob, useCancelJob, getGetJobQueryKey } from "@workspace/api-client-react";
import { CodeEditor } from "@/components/code-editor";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Progress } from "@/components/ui/progress";
import { ScrollArea } from "@/components/ui/scroll-area";
import { useToast } from "@/hooks/use-toast";
import { cn } from "@/lib/utils";

type RenderInputQuality = "low" | "medium" | "high" | "production";

const RenderJobStatus = {
  queued: "queued",
  running: "running",
  completed: "completed",
  failed: "failed",
  cancelled: "cancelled",
} as const;

const DEFAULT_CODE = `from manim import *

class TestScene(Scene):
    def construct(self):
        circle = Circle()
        self.play(Create(circle))
        self.wait(1)
`;

export default function StudioPage() {
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const [code, setCode] = useState(DEFAULT_CODE);
  const [sceneName, setSceneName] = useState("");
  const [quality, setQuality] = useState<RenderInputQuality>("medium");
  const [activeJobId, setActiveJobId] = useState<string | null>(null);
  
  const [logs, setLogs] = useState<string>("");
  const [wsConnected, setWsConnected] = useState(false);
  const wsRef = useRef<WebSocket | null>(null);

  const validateMutation = useValidateCode();
  const submitMutation = useSubmitRender();
  const cancelMutation = useCancelJob();

  const { data: activeJob } = useGetJob(activeJobId || "", {
    query: {
      enabled: !!activeJobId,
      queryKey: getGetJobQueryKey(activeJobId || ""),
      refetchInterval: (query) => {
        const status = query.state.data?.status;
        if (status === RenderJobStatus.queued || status === RenderJobStatus.running) {
          return 2000;
        }
        return false;
      }
    }
  });

  useEffect(() => {
    if (!activeJobId || (activeJob?.status !== RenderJobStatus.running && activeJob?.status !== RenderJobStatus.queued)) {
      if (wsRef.current) {
        wsRef.current.close();
        wsRef.current = null;
      }
      setWsConnected(false);
      return;
    }

    if (!wsRef.current) {
      const protocol = location.protocol === 'https:' ? 'wss' : 'ws';
      const ws = new WebSocket(`${protocol}://${location.host}/api/ws/jobs/${activeJobId}`);
      
      ws.onopen = () => setWsConnected(true);
      ws.onmessage = (event) => {
        setLogs(prev => prev + event.data + "\n");
      };
      ws.onclose = () => setWsConnected(false);
      
      wsRef.current = ws;
    }

    return () => {
      if (wsRef.current && (activeJob?.status === RenderJobStatus.completed || activeJob?.status === RenderJobStatus.failed)) {
        wsRef.current.close();
        wsRef.current = null;
        setWsConnected(false);
      }
    };
  }, [activeJobId, activeJob?.status]);

  const handleValidate = async () => {
    try {
      const result = await validateMutation.mutateAsync({ data: { code } });
      if (result.valid) {
        toast({
          title: "Code Valid",
          description: `Found scenes: ${result.scenes?.join(", ") || "None"}`,
        });
        if (!sceneName && result.scenes && result.scenes.length > 0) {
          setSceneName(result.scenes[0]);
        }
      } else {
        toast({
          title: "Validation Failed",
          description: result.errors?.join("\n"),
          variant: "destructive"
        });
      }
    } catch {
      toast({
        title: "Validation Error",
        description: "Failed to validate code.",
        variant: "destructive"
      });
    }
  };

  const handleSubmit = async () => {
    try {
      setLogs("");
      const job = await submitMutation.mutateAsync({
        data: {
          code,
          sceneName: sceneName || undefined,
          quality
        }
      });
      setActiveJobId(job.id);
      toast({
        title: "Render Job Submitted",
        description: "Your render job is now queued."
      });
    } catch {
      toast({
        title: "Submission Error",
        description: "Failed to submit render job.",
        variant: "destructive"
      });
    }
  };

  const handleCancel = async () => {
    if (!activeJobId) return;
    try {
      await cancelMutation.mutateAsync({ jobId: activeJobId });
      toast({
        title: "Job Cancelled",
        description: "The render job has been cancelled."
      });
    } catch {
      toast({
        title: "Error",
        description: "Failed to cancel job.",
        variant: "destructive"
      });
    }
  };

  const isRendering = activeJob?.status === RenderJobStatus.queued || activeJob?.status === RenderJobStatus.running;

  return (
    <div className="flex flex-col h-full w-full">
      <header className="h-14 border-b border-border flex items-center px-4 shrink-0 bg-card">
        <h1 className="text-sm font-semibold tracking-tight">Studio</h1>
      </header>

      <div className="flex-1 flex flex-col md:flex-row overflow-hidden">
        <div className="flex-1 flex flex-col min-w-0 border-r border-border">
          <div className="flex-1 p-4 relative">
            <CodeEditor 
              value={code} 
              onChange={setCode}
              className="h-full shadow-sm"
              readOnly={isRendering}
            />
          </div>
          
          <div className="h-1/3 min-h-[200px] border-t border-border bg-[#0a0a0a] flex flex-col">
            <div className="flex items-center justify-between px-4 py-2 border-b border-border/50 bg-card/50">
              <span className="text-xs font-mono font-semibold text-muted-foreground flex items-center gap-2">
                CONSOLE {wsConnected && <span className="w-2 h-2 rounded-full bg-green-500" />}
              </span>
            </div>
            <ScrollArea className="flex-1 p-4 font-mono text-xs text-muted-foreground whitespace-pre-wrap">
              {logs || "No output yet. Submit a render to see logs."}
              {activeJob?.errorMessage && (
                <div className="text-destructive mt-4 font-semibold">
                  Error: {activeJob.errorMessage}
                </div>
              )}
            </ScrollArea>
          </div>
        </div>

        <div className="w-full md:w-80 bg-sidebar border-l border-border flex flex-col shrink-0 overflow-y-auto">
          <div className="p-6 space-y-6">
            
            <div className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="sceneName">Scene Name</Label>
                <Input 
                  id="sceneName"
                  placeholder="e.g. TestScene (Optional)" 
                  value={sceneName}
                  onChange={(e) => setSceneName(e.target.value)}
                  disabled={isRendering}
                />
                <p className="text-xs text-muted-foreground">Leave blank to render all scenes.</p>
              </div>

              <div className="space-y-2">
                <Label>Quality</Label>
                <Select value={quality} onValueChange={(v) => setQuality(v as RenderInputQuality)} disabled={isRendering}>
                  <SelectTrigger>
                    <SelectValue placeholder="Select quality" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="low">Low (480p, 15fps)</SelectItem>
                    <SelectItem value="medium">Medium (720p, 30fps)</SelectItem>
                    <SelectItem value="high">High (1080p, 60fps)</SelectItem>
                    <SelectItem value="production">Production (1440p, 60fps)</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>

            <div className="space-y-3 pt-4 border-t border-border">
              <Button 
                className="w-full justify-between" 
                variant="secondary"
                onClick={handleValidate}
                disabled={validateMutation.isPending || isRendering}
              >
                Validate Code
                {validateMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <Check className="w-4 h-4" />}
              </Button>

              {!isRendering ? (
                <Button 
                  className="w-full justify-between bg-primary text-primary-foreground hover:bg-primary/90"
                  onClick={handleSubmit}
                  disabled={submitMutation.isPending}
                >
                  Render Animation
                  <Play className="w-4 h-4" />
                </Button>
              ) : (
                <Button 
                  className="w-full justify-between" 
                  variant="destructive"
                  onClick={handleCancel}
                  disabled={cancelMutation.isPending}
                >
                  Cancel Render
                  {cancelMutation.isPending ? <Loader2 className="w-4 h-4 animate-spin" /> : <X className="w-4 h-4" />}
                </Button>
              )}
            </div>

            {activeJob && (
              <div className="mt-8 space-y-4 pt-6 border-t border-border">
                <div className="flex items-center justify-between">
                  <h3 className="text-sm font-semibold">Job Status</h3>
                  <span className={cn(
                    "text-xs px-2 py-0.5 rounded-full font-medium capitalize",
                    activeJob.status === RenderJobStatus.completed && "bg-green-500/20 text-green-400",
                    activeJob.status === RenderJobStatus.failed && "bg-red-500/20 text-red-400",
                    activeJob.status === RenderJobStatus.running && "bg-blue-500/20 text-blue-400 animate-pulse",
                    activeJob.status === RenderJobStatus.queued && "bg-yellow-500/20 text-yellow-400",
                    activeJob.status === RenderJobStatus.cancelled && "bg-gray-500/20 text-gray-400"
                  )}>
                    {activeJob.status}
                  </span>
                </div>

                {activeJob.status === RenderJobStatus.running && (
                  <div className="space-y-2">
                    <div className="flex justify-between text-xs text-muted-foreground">
                      <span>Progress</span>
                      <span>{Math.round(activeJob.progress || 0)}%</span>
                    </div>
                    <Progress value={activeJob.progress || 0} className="h-2" />
                  </div>
                )}

                {activeJob.status === RenderJobStatus.completed && activeJob.videoUrl && (
                  <div className="space-y-4 animate-in fade-in zoom-in duration-300">
                    <div className="rounded-md overflow-hidden border border-border shadow-lg bg-black aspect-video flex items-center justify-center relative">
                       <video 
                         src={`/api/jobs/${activeJob.id}/video`} 
                         controls 
                         className="w-full h-full object-contain"
                         autoPlay
                       />
                    </div>
                    
                    <Button asChild className="w-full" variant="outline">
                      <a href={`/api/jobs/${activeJob.id}/download`} download>
                        <Download className="w-4 h-4 mr-2" />
                        Download MP4
                      </a>
                    </Button>
                  </div>
                )}
                
                {activeJob.status === RenderJobStatus.failed && (
                   <div className="rounded-md bg-destructive/10 border border-destructive/20 p-3 flex items-start gap-3 text-sm text-destructive-foreground">
                     <AlertCircle className="w-4 h-4 mt-0.5 shrink-0 text-red-500" />
                     <p>Render failed. Check the console for details.</p>
                   </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
