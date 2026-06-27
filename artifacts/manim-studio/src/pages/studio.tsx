import { useState, useEffect, useRef } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { Play, Check, X, Loader2, Download, AlertCircle } from "lucide-react";
import { useSubmitRender, useValidateCode, useGetJob, useCancelJob, getGetJobQueryKey } from "@workspace/api-client-react";
import { CodeEditor } from "@/components/code-editor";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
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
      toast({ title: "Validation Error", description: "Failed to validate code.", variant: "destructive" });
    }
  };

  const handleSubmit = async () => {
    try {
      setLogs("");
      const job = await submitMutation.mutateAsync({
        data: { code, sceneName: sceneName || undefined, quality }
      });
      setActiveJobId(job.id);
      toast({ title: "Render Job Submitted", description: "Your render job is now queued." });
    } catch {
      toast({ title: "Submission Error", description: "Failed to submit render job.", variant: "destructive" });
    }
  };

  const handleCancel = async () => {
    if (!activeJobId) return;
    try {
      await cancelMutation.mutateAsync({ jobId: activeJobId });
      toast({ title: "Job Cancelled", description: "The render job has been cancelled." });
    } catch {
      toast({ title: "Error", description: "Failed to cancel job.", variant: "destructive" });
    }
  };

  const isRendering = activeJob?.status === RenderJobStatus.queued || activeJob?.status === RenderJobStatus.running;

  return (
    <div className="flex flex-col h-full w-full">
      {/* ── Toolbar ── */}
      <header className="h-14 border-b border-border flex items-center gap-3 px-4 shrink-0 bg-card">
        <h1 className="text-sm font-semibold tracking-tight shrink-0 pr-3 border-r border-border mr-1">Studio</h1>

        {/* Scene name */}
        <Input
          placeholder="Scene name (optional)"
          value={sceneName}
          onChange={(e) => setSceneName(e.target.value)}
          disabled={isRendering}
          className="h-8 w-44 text-xs"
        />

        {/* Quality */}
        <Select value={quality} onValueChange={(v) => setQuality(v as RenderInputQuality)} disabled={isRendering}>
          <SelectTrigger className="h-8 w-44 text-xs">
            <SelectValue placeholder="Quality" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="low">Low (480p, 15fps)</SelectItem>
            <SelectItem value="medium">Medium (720p, 30fps)</SelectItem>
            <SelectItem value="high">High (1080p, 60fps)</SelectItem>
            <SelectItem value="production">Production (1440p, 60fps)</SelectItem>
          </SelectContent>
        </Select>

        <div className="h-5 w-px bg-border mx-1 shrink-0" />

        {/* Validate */}
        <Button
          variant="secondary"
          size="sm"
          className="h-8 gap-2 text-xs"
          onClick={handleValidate}
          disabled={validateMutation.isPending || isRendering}
        >
          {validateMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Check className="w-3.5 h-3.5" />}
          Validate
        </Button>

        {/* Render / Cancel */}
        {!isRendering ? (
          <Button
            size="sm"
            className="h-8 gap-2 text-xs bg-primary text-primary-foreground hover:bg-primary/90"
            onClick={handleSubmit}
            disabled={submitMutation.isPending}
          >
            <Play className="w-3.5 h-3.5" />
            Render
          </Button>
        ) : (
          <Button
            variant="destructive"
            size="sm"
            className="h-8 gap-2 text-xs"
            onClick={handleCancel}
            disabled={cancelMutation.isPending}
          >
            {cancelMutation.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <X className="w-3.5 h-3.5" />}
            Cancel
          </Button>
        )}

        {/* Job status pill */}
        {activeJob && (
          <span className={cn(
            "ml-1 text-xs px-2 py-0.5 rounded-full font-medium capitalize shrink-0",
            activeJob.status === RenderJobStatus.completed && "bg-green-500/20 text-green-400",
            activeJob.status === RenderJobStatus.failed && "bg-red-500/20 text-red-400",
            activeJob.status === RenderJobStatus.running && "bg-blue-500/20 text-blue-400 animate-pulse",
            activeJob.status === RenderJobStatus.queued && "bg-yellow-500/20 text-yellow-400",
            activeJob.status === RenderJobStatus.cancelled && "bg-gray-500/20 text-gray-400"
          )}>
            {activeJob.status === RenderJobStatus.running
              ? `Rendering ${Math.round(activeJob.progress || 0)}%`
              : activeJob.status}
          </span>
        )}

        {/* Download button when complete */}
        {activeJob?.status === RenderJobStatus.completed && activeJob.videoUrl && (
          <Button asChild variant="outline" size="sm" className="h-8 gap-2 text-xs ml-auto shrink-0">
            <a href={`/api/jobs/${activeJob.id}/download`} download>
              <Download className="w-3.5 h-3.5" />
              Download MP4
            </a>
          </Button>
        )}
      </header>

      {/* Progress bar under toolbar while rendering */}
      {activeJob?.status === RenderJobStatus.running && (
        <Progress value={activeJob.progress || 0} className="h-0.5 rounded-none" />
      )}

      {/* ── Main area ── */}
      <div className="flex-1 flex flex-col overflow-hidden min-h-0">
        {/* Code editor */}
        <div className="flex-1 p-4 min-h-0">
          <CodeEditor
            value={code}
            onChange={setCode}
            className="h-full shadow-sm"
            readOnly={isRendering}
          />
        </div>

        {/* Video preview (only when complete) */}
        {activeJob?.status === RenderJobStatus.completed && activeJob.videoUrl && (
          <div className="shrink-0 border-t border-border bg-black flex items-center justify-center" style={{ height: 260 }}>
            <video
              src={`/api/jobs/${activeJob.id}/video`}
              controls
              autoPlay
              className="h-full max-w-full object-contain"
            />
          </div>
        )}

        {/* Failed banner */}
        {activeJob?.status === RenderJobStatus.failed && (
          <div className="shrink-0 border-t border-border bg-destructive/10 px-4 py-2 flex items-center gap-2 text-sm text-destructive">
            <AlertCircle className="w-4 h-4 shrink-0" />
            Render failed — check the console below for details.
          </div>
        )}

        {/* Console */}
        <div className="h-48 shrink-0 border-t border-border bg-[#0a0a0a] flex flex-col">
          <div className="flex items-center gap-2 px-4 py-1.5 border-b border-border/50 bg-card/50">
            <span className="text-xs font-mono font-semibold text-muted-foreground">CONSOLE</span>
            {wsConnected && <span className="w-2 h-2 rounded-full bg-green-500" />}
          </div>
          <ScrollArea className="flex-1 p-4 font-mono text-xs text-muted-foreground whitespace-pre-wrap">
            {logs || "No output yet. Submit a render to see logs."}
            {activeJob?.errorMessage && (
              <div className="text-destructive mt-4 font-semibold">Error: {activeJob.errorMessage}</div>
            )}
          </ScrollArea>
        </div>
      </div>
    </div>
  );
}
