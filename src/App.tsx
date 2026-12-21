import { checklistView } from "./checklistView";
import { RunStatus, startRun } from "./autonomous";
import { entryForm } from './entryForm';
import { serverAcceptance, serverObjective, serverProjectFiles } from "./serverBootstrap";
import { isBudgetLedger, isChecklist, reviewDescription, versionedBrief } from "./projectBootstrap";
import { readyForReview, baseStyles, persistentStateHook, projectTests, frontendAcceptance, frontendIssues, localFrontendBrief, planningInstructions } from "./projectBootstrap";
import { StudioPreviewPane } from "./studioPreviewPane";
import { StudioComposer, defaultExecution } from "./studioComposer";
import { parseStudioAction } from "./studioActions";
import { TaskRecoveryPanel } from "./taskRecovery";
import type { CenterTab } from "./studioNavigation";
import { formatTaskStatusFr, looksLikeStructuredRefusal, looksLikeContextWindowFailure, looksLikeModelTransportFailure, isLocalContextWindowPreflightFailure, isMarkdownPath, extractTicketDraftsFromPlan, buildInitialProjectRequest, unconfirmedProjectBuildMessage } from "./studioUiModel";
import { useStudioProjects } from "./hooks/useStudioProjects";
import { AsyncState } from "./asyncState";
import { useStudioGit } from "./hooks/useStudioGit";
import { useStudioPreview } from "./hooks/useStudioPreview";
import { useStudioEditor } from "./hooks/useStudioEditor";
import { useStudioTasks } from "./hooks/useStudioTasks";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { loadThemePrefs, saveTheme, THEME_IDS, THEME_LABELS, type ThemeId } from "./themes";
import * as api from "./api";
import { saveChatMessages, type ChatMessage } from "./chatStorage";
import { saveActiveTask } from "./taskStorage";

import { STACK_PRESET_CUSTOM, STACK_PRESET_NONE, type StackAddonCategoryId, composeStackString, emptyStackAddons } from "./stackConfig";
import { AgentCapabilitiesTable } from "./agentCapabilities";
import { CodeEditor } from "./codeEditor";
import { DevServerLogView } from "./devServerLogView";
import { riskLabel } from "./inferActionRisk";
import { MarkdownBlock } from "./markdownBlock";
import { CODE_MODE_OPTIONS, loadPersistedCodeMode, persistCodeMode } from "./studioConstants";
import type { StudioCodeMode } from "./api";
import { buildDesignPolicyHint, DESIGN_DOC_AGENT_STRUCTURE_SPEC_EN, DESIGN_DOC_AGENT_STUDIO_HINT_COMPACT_EN, designTokensToCss, designTokensToJson, normalizeDesignDoc, parseDesignDoc } from "./designDoc";
import { DesignVisualBoard } from "./designVisualBoard";
import { EditorFileTree } from "./editorFileTree";
import { TaskDetailEventsGrouped, TaskDetailProgressView, TaskDetailWorkflowView, mergeProgressWithEventProgress } from "./taskDetailUi";
import type { DeliveryStepId } from "./deliveryCycle";
import { DeliveryCycle } from "./deliveryCyclePanel";
import { bufferDirty, filterPaths } from "./editorSession";
import { ForkTreePanel } from "./forkTreePanel";
import { redactSecrets, summarizeSendContext } from "./sendContext";
import { SendContextSummaryPanel } from "./sendContextSummary";
import { SwarmIsolationPanel } from "./swarmIsolationPanel";
import { TaskArtifactsPanel } from "./taskArtifacts";
import { TaskReviewPanel } from "./taskReview";
import { TaskOutcomeSummary, taskFeedbackKind, taskFeedbackTitle } from "./taskOutcome";
import { DaemonOpsPanel } from "./daemonOpsPanel";
import { WorkspaceHeader, WorkspaceTools, MobileWorkspaceNav, ChatWelcome } from "./workspaceChrome";
import { useNotifyOnMessage } from "./notifications/useNotifyOnMessage";
import { Sidebar, getTabsForGroup, getDefaultGroup, getGroupForTab } from "./sidebar";
import { ProjectDashboard } from "./projectDashboard";
import { KanbanBoard } from "./kanbanBoard";
import { Accordion, type AccordionItem } from "./accordion";
import { StackWizard } from "./stackWizard";
import { Input } from "./components/ui/input";
import { Textarea } from "./components/ui/textarea";
import { Select } from "./components/ui/select";
import { Checkbox } from "./components/ui/checkbox";
import { Button } from "./components/ui/button";
import { Bot, ArrowUp, Route, ShieldCheck, Sparkles } from "lucide-react";

const AGENT_OPTIONS: { value: string; label: string; hint: string }[] = [
  {
    value: "",
    label: "Automatique",
    hint: "Le daemon route vers le chef de projet Code Studio ; la liste ci-dessous sert de préférence pour les sous-agents délégués.",
  },
  {
    value: "studio_scaffold",
    label: "Squelette d’app",
    hint: "Préférence sous-agent : structure minimale (README, manifeste, entrées) selon la stack du projet.",
  },
  {
    value: "studio_frontend",
    label: "Frontend",
    hint: "Préférence sous-agent : composants UI, styles, accessibilité, routing client.",
  },
  {
    value: "studio_backend",
    label: "Backend",
    hint: "Préférence sous-agent : API, persistance légère, CORS, configuration.",
  },
  {
    value: "studio_fullstack",
    label: "Full-stack",
    hint: "Préférence sous-agent : frontend + backend cohérents dans un même passage.",
  },
  {
    value: "studio_planner",
    label: "Planification (lecture seule)",
    hint: "Préférence sous-agent : explorer le dépôt et mettre à jour CODE_STUDIO_PLAN.md uniquement.",
  },
];

export type { CenterTab };

const CENTER_TAB_ITEMS: { id: CenterTab; label: string; testId?: string }[] = [
  { id: "dashboard", label: "Tableau de bord" },
  { id: "kanban", label: "Kanban", testId: "studio-kanban-tab" },
  { id: "editor", label: "Éditeur" },
  { id: "preview", label: "Aperçu" },
  { id: "plan", label: "Plan" },
  { id: "design", label: "Design" },
  { id: "branches", label: "Branches", testId: "studio-branches-tab" },
  { id: "logs", label: "Logs serveur" },
  { id: "cockpit", label: "Cockpit" },
  { id: "docs", label: "Documentation", testId: "studio-doc-tab" },
  { id: "agents", label: "Agents", testId: "studio-agents-tab" },
  { id: "settings", label: "Paramètres", testId: "studio-settings-tab" },
];

const CENTER_TAB_STORAGE_KEY = "studio.centerTab";

function loadPersistedCenterTab(): CenterTab {
  if (typeof window === "undefined") return "dashboard";
  try {
    const stored = window.localStorage.getItem(CENTER_TAB_STORAGE_KEY);
    if (!stored) return "dashboard";
    const allowed = new Set<CenterTab>(CENTER_TAB_ITEMS.map((t) => t.id));
    return allowed.has(stored as CenterTab) ? (stored as CenterTab) : "dashboard";
  } catch {
    return "dashboard";
  }
}

export default function App() {
  const [workspaceToolsOpen, setWorkspaceToolsOpen] = useState(false);
  const [editorTreeOpen, setEditorTreeOpen] = useState(true);
  const [sidebarOpen, setSidebarOpen] = useState<boolean>(() => {
    if (typeof window !== "undefined" && window.matchMedia("(max-width: 900px)").matches) return false;
    if (typeof localStorage !== "undefined") {
      try {
        const saved = localStorage.getItem("akasha-studio-sidebar-open");
        return saved === null ? true : saved === "1";
      } catch {
        return true;
      }
    }
    return true;
  });
  const [activeGroup, setActiveGroup] = useState<string>(getDefaultGroup());
  useEffect(() => {
    const narrowWindow = window.matchMedia("(max-width: 900px)");
    const onResize = () => { if (narrowWindow.matches) setSidebarOpen(false); else setEditorTreeOpen(true); };
    narrowWindow.addEventListener("change", onResize);
    return () => narrowWindow.removeEventListener("change", onResize);
  }, []);
  const [newProjectName, setNewProjectName] = useState("Mon application");
  const [newProjectSummary, setNewProjectSummary] = useState("");
  const [newStackPresetId, setNewStackPresetId] = useState(STACK_PRESET_NONE);
  const [newStackCustomText, setNewStackCustomText] = useState("");
  const [newStackAddons, setNewStackAddons] = useState(() => emptyStackAddons());
  const [renameDraft, setRenameDraft] = useState("");
  const [stackPresetId, setStackPresetId] = useState(STACK_PRESET_NONE);
  const [stackCustomText, setStackCustomText] = useState("");
  const [stackAddons, setStackAddons] = useState(() => emptyStackAddons());
  const [includeFileRefs, setIncludeFileRefs] = useState(true);
  const [includeCriteriaOnSend, setIncludeCriteriaOnSend] = useState(true);
  const [includeDesignOnSend, setIncludeDesignOnSend] = useState(true);
  const [includePolicyOnSend, setIncludePolicyOnSend] = useState(true);
  const [permissionMode, setPermissionMode] = useState<string | null>(null);
  const [inspectedForkTaskId, setInspectedForkTaskId] = useState<string | null>(null);
  const [forkEvents, setForkEvents] = useState<api.TaskEventEntry[]>([]);
  const [worktrees, setWorktrees] = useState<api.StudioWorktreeRecord[]>([]);
  const [worktreeBusy, setWorktreeBusy] = useState(false);
  const [worktreeNotice, setWorktreeNotice] = useState<string | null>(null);
  const [centerTab, setCenterTabState] = useState<CenterTab>(() => loadPersistedCenterTab());
  /** Index code-RAG (recherche / contexte agent) pour le projet sélectionné. */
  const [codeRagStatus, setCodeRagStatus] = useState<api.CodeRagStatus | null>(null);
  const [codeRagStatusLoading, setCodeRagStatusLoading] = useState(false);
  const [codeRagStatusError, setCodeRagStatusError] = useState<string | null>(null);
  const [codeRagReindexBusy, setCodeRagReindexBusy] = useState(false);
  const [dashboardLastSyncAt, setDashboardLastSyncAt] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [compactRetryTaskId, setCompactRetryTaskId] = useState<string | null>(null);
  const [status, setStatus] = useState("");
  const [cloneUrl, setCloneUrl] = useState("");
  const [chatInput, setChatInput] = useState("");
  const [chatSendBusy, setChatSendBusy] = useState(false);
  const [autoMode,setAutoMode]=useState(false)
  const [runningProject,setRunningProject]=useState<string|null>(null)
  const chatSendLock = useRef(false);
  const [chatDeliveryMode, setChatDeliveryMode] = useState<"immediate" | "steering" | "follow_up">("follow_up");
  const [chatIncognito, setChatIncognito] = useState(false);
  const [handoffModel, setHandoffModel] = useState("");
  const [handoffProvider, setHandoffProvider] = useState("");
  const [forkDialog, setForkDialog] = useState<{
    open: boolean;
    index: number;
    parentTaskId: string;
    sourceText: string;
  } | null>(null);
  const [forkInitialInstruction, setForkInitialInstruction] = useState("");
  const [agent, setAgent] = useState("");
  const [activeTocSection, setActiveTocSection] = useState<string>("agents-overview");
  const selectedIdRef = useRef<string | null>(null);

  const [modalCreateOpen, setModalCreateOpen] = useState(false);
  const [modalLoadOpen, setModalLoadOpen] = useState(false);
  /** Répartition centre / chat : équilibré, plein centre, plein chat. */
  const [mainSplit, setMainSplit] = useState<"balanced" | "center" | "chat">("chat");
  const setCenterTab = useCallback<React.Dispatch<React.SetStateAction<CenterTab>>>((tab) => {
    setCenterTabState(tab);
    setMainSplit(previous => previous === "chat" ? "balanced" : previous);
  }, []);
  /** Menu header ouvert : null ou id section. */
  const [openHeaderMenu, setOpenHeaderMenu] = useState<null | "project" | "evolutions" | "ops" | "agent">(null);
  const [dashboardProjectSettingsOpen, setDashboardProjectSettingsOpen] = useState(false);
  const [gitStatusPopoverOpen, setGitStatusPopoverOpen] = useState(false);
  const [designViewMode, setDesignViewMode] = useState<"split" | "visual" | "source">("split");
  const [taskDetailForId, setTaskDetailForId] = useState<string | null>(null);
  const [taskDetailLoading, setTaskDetailLoading] = useState(false);
  const [taskDetailError, setTaskDetailError] = useState<string | null>(null);
  const [taskDetailPayload, setTaskDetailPayload] = useState<{
    task: api.TaskStatusResponse;
    events: api.TaskEventEntry[];
  } | null>(null);
  const [taskDetailLiveMode, setTaskDetailLiveMode] = useState<"sse" | "polling" | null>(null);
  const [chatOptionsOpen, setChatOptionsOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("studio.chatOptionsOpen") === "1";
  });
  const [chatSuggestionsOpen, setChatSuggestionsOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("studio.chatSuggestionsOpen") === "1";
  });
  const [buildLogOpen, setBuildLogOpen] = useState(() => {
    if (typeof window === "undefined") return false;
    return window.localStorage.getItem("studio.buildLogOpen") === "1";
  });
  const [taskDetailTab, setTaskDetailTab] = useState<"events" | "progress" | "workflow" | "summary">("events");
  const [uiTheme, setUiTheme] = useState<ThemeId>(() => loadThemePrefs().theme);
  const [uiDensity, setUiDensity] = useState<"normal" | "compact">(() => {
    const prefs = loadThemePrefs();
    if (prefs.forceCompactDensity) return "compact";
    const stored = typeof window !== "undefined" ? window.localStorage.getItem("studio.uiDensity") : null;
    return stored === "compact" ? "compact" : "normal";
  });

  const [codeMode, setCodeMode] = useState<StudioCodeMode>(() => loadPersistedCodeMode());
  const [policyHintOneShot, setPolicyHintOneShot] = useState("");
  const [delegateSingleLevel, setDelegateSingleLevel] = useState(false);
  const [evolutionSummaryDraft, setEvolutionSummaryDraft] = useState("");
  const [projectSummaryDraft, setProjectSummaryDraft] = useState("");
  const [policyNotesDraft, setPolicyNotesDraft] = useState("");
  const [ticketEnforcementModeDraft, setTicketEnforcementModeDraft] = useState<"off" | "soft" | "strict">("off");
  const [activeTicketId, setActiveTicketId] = useState<string | null>(null);
  /** Definition of Done : texte libre ou JSON critères (réutilisé pour chaque envoi tant que non vide). */
  const [acceptanceCriteriaDraft, setAcceptanceCriteriaDraft] = useState("");
  const [planDocText, setPlanDocText] = useState("");
  const [planDocSnapshot, setPlanDocSnapshot] = useState("");
  const [planDocLoading, setPlanDocLoading] = useState(false);
  const [designDocText, setDesignDocText] = useState("");
  const [designDocSnapshot, setDesignDocSnapshot] = useState("");
  const [designDocLoading, setDesignDocLoading] = useState(false);
  const [autoApplyDesign, setAutoApplyDesign] = useState(true);
  const [planMarkdownPreview, setPlanMarkdownPreview] = useState(false);
  const [designMarkdownPreview, setDesignMarkdownPreview] = useState(false);
  const [showAgentMatrix, setShowAgentMatrix] = useState(false);
  const [daemonStatus, setDaemonStatus] = useState<api.DaemonStatus>({ ok: false, label: "Vérification…" });
  const [daemonChecking, setDaemonChecking] = useState(true);
  const [daemonRetry, setDaemonRetry] = useState(0);
  const [userGuideDoc, setUserGuideDoc] = useState("");
  const [userGuideLoading, setUserGuideLoading] = useState(false);
  const [userGuideError, setUserGuideError] = useState<string | null>(null);

  useNotifyOnMessage(taskDetailError, "error", "Détail tâche");
  useNotifyOnMessage(userGuideError, "error", "Documentation");
  const appliedCssVarsRef = useRef<Set<string>>(new Set());
  /** Buffers live events received before the initial task-detail fetch completes. */
  const taskDetailLiveSnapshotRef = useRef<api.TaskEventEntry[] | null>(null);


  const syncCodeRagAfterFileChange = useCallback((projectId: string) => {
    void api
      .reindexCodeRag(projectId, false)
      .then((s) => {
        if (selectedIdRef.current !== projectId) return;
        setCodeRagStatus(s);
        setCodeRagStatusError(null);
      })
      .catch((e) => {
        if (selectedIdRef.current === projectId) setCodeRagStatusError(String(e));
      });
  }, []);

  const {
    projectsLoading, projectsError,
    selectedProject,
    selectedId,
    setProjects,
    refreshProjects,
    setSelectedId,
    openDeleteProjectDialog,
    projects,
    deleteProjectDialog,
    deleteProjectBusy,
    setDeleteProjectDialog,
    deletePrecheckLoading,
    deletePrecheck,
    onConfirmDeleteProject
  } = useStudioProjects({ setError, setOpenHeaderMenu, setModalLoadOpen, setStatus });

  const {
    gitError,
    gitHeadBranch,
    gitWorktreeClean,
    gitWorktreeLines,
    setGitHeadBranch,
    setGitWorktreeClean,
    setGitWorktreeLines,
    setEvolutions,
    setGitCompareBase,
    setGitCompareTarget,
    setGitCompareResult,
    refreshGitBranches,
    refreshGitConflicts,
    gitCompareBase,
    gitCompareTarget,
    evoLabel,
    setSelectedEvoId,
    setEvoLabel,
    selectedEvoId,
    activeBranch,
    evolutions,
    gitBranchesLoading,
    gitBranches,
    refreshEvolutions,
    gitCompareResult,
    gitMergeInProgress,
    gitConflicts
  } = useStudioGit({ selectedId, centerTab });

  const preview = useStudioPreview({ selectedId, setError, setCenterTab, setStatus, centerTab });
  const { setStaticPreviewBlobUrl, buildCmd, setBuildCmd, onBuild, buildLog, buildState, devServerLog } = preview;
  const [executionOptions, setExecutionOptions] = useState(defaultExecution);
  const [pendingProjectBootstrap, setPendingProjectBootstrap] = useState<{
    projectId: string;
    name: string;
    message: string;
    server?: string;
    brief?: ReturnType<typeof localFrontendBrief>;
    limits: Pick<typeof executionOptions, "cycles" | "seconds" | "tokens">;
    model?: { provider: string; model: string };
    codeMode: StudioCodeMode;
    ticketEnforcementMode: "off" | "soft" | "strict";
  } | null>(null);
  useEffect(() => setExecutionOptions(defaultExecution), [selectedId]);

  const {
    filesLoading, filesError, loadFiles, editorLoading, editorError, searchSummary,
    setFiles,
    setEditorText,
    setSavedEditorText,
    filePath,
    editorBinary,
    editorDirty,
    reloadOpenFileFromServer, reloadChangedEditorFiles,
    filePathRef,
    editorDirtyRef,
    editorBinaryRef,
    editorQuickQuery,
    setEditorQuickQuery,
    files,
    openFile,
    onDeleteFile,
    handleStudioRename,
    editorBuffers,
    activateBuffer,
    closeEditorTab,
    saveEditor,
    setEditorMarkdownPreview,
    editorMarkdownPreview,
    editorText,
    onEditorChange,
    setEditorDiagnostics,
    editorSearchQuery,
    setEditorSearchQuery,
    onSearchProject,
    editorSearchBusy,
    editorSearchHits,
    editorDiagnostics,
    confirmDiscardDrafts
  } = useStudioEditor({ selectedId, setStaticPreviewBlobUrl, setError, syncCodeRagAfterFileChange, setStatus, centerTab });
  useEffect(() => {
    if (filePath && window.innerWidth <= 900) setEditorTreeOpen(false);
  }, [filePath]);

  const {
    resumeTaskTracking,
    lastObservedModel,
    pollTaskAbortRef,
    setPendingHumanInput,
    setHumanReplyDraft,
    setTaskTrace,
    setChat,
    pollTask,
    taskTrace,
    pendingHumanInput,
    humanReplyDraft,
    humanRefusalStreak,
    setHumanRefusalStreak,
    setHumanReplyBusy,
    dashboardActiveTask,
    pendingInbox,
    humanInputRiskLevel,
    humanReplyBusy,
    chat,
    chatHasUnseen,
    chatLogRef,
    chatPinnedByUserRef,
    setChatHasUnseen,
    lastAssistant
  } = useStudioTasks({ selectedId, setAcceptanceCriteriaDraft, setFiles, syncCodeRagAfterFileChange, filePathRef, editorDirtyRef, editorBinaryRef, setEditorText, setSavedEditorText, setStaticPreviewBlobUrl, setForkEvents });

  const activeTask = taskTrace && !taskTrace.done ? taskTrace : null;
  const taskTraceFailureMessage = taskTrace?.outcome?.reason || taskTrace?.line;
  const previousChatDeliveryTaskId = useRef<string | null>(null);
  useEffect(() => {
    const activeTaskId = activeTask?.id ?? null;
    if (previousChatDeliveryTaskId.current !== activeTaskId) {
      previousChatDeliveryTaskId.current = activeTaskId;
      setChatDeliveryMode("follow_up");
    }
  }, [activeTask?.id]);

  const parsedDesignDoc = useMemo(() => parseDesignDoc(designDocText), [designDocText]);
  const designHint = useMemo(() => buildDesignPolicyHint(parsedDesignDoc), [parsedDesignDoc]);
  const userGuideToc = useMemo(() => {
    if (!userGuideDoc) return [];
    return userGuideDoc
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter((line) => /^#{1,3}\s+/.test(line))
      .map((line) => {
        const match = /^(#{1,3})\s+(.+)$/.exec(line);
        if (!match) return null;
        const level = match[1].length;
        const label = match[2].trim();
        const id = label
          .toLowerCase()
          .replace(/[`*_~()[\]{}<>]/g, "")
          .replace(/[^a-z0-9\s-]/g, "")
          .replace(/\s+/g, "-")
          .replace(/-+/g, "-")
          .replace(/^-|-$/g, "");
        return { level, label, id };
      })
      .filter((item): item is { level: number; label: string; id: string } => Boolean(item?.id));
  }, [userGuideDoc]);

  const composedStack = useMemo(
    () => composeStackString(stackPresetId, stackCustomText, stackAddons),
    [stackPresetId, stackCustomText, stackAddons],
  );

  const dashboardProjectMeta = useMemo<api.StudioProjectMeta | null>(() => {
    if (!selectedProject) return null;
    return {
      id: selectedProject.id,
      name: selectedProject.name,
      created_at: "",
      tech_stack: composedStack.trim() ? composedStack.trim() : null,
      git_branch: gitHeadBranch ?? null,
      git_worktree_clean: gitWorktreeClean ?? null,
      git_worktree_lines: gitWorktreeLines,
      project_summary: projectSummaryDraft.trim() ? projectSummaryDraft.trim() : null,
      evolution_summary: evolutionSummaryDraft.trim() ? evolutionSummaryDraft.trim() : null,
      policy_notes: policyNotesDraft.trim() ? policyNotesDraft.trim() : null,
    };
  }, [
    selectedProject,
    composedStack,
    gitHeadBranch,
    gitWorktreeClean,
    gitWorktreeLines,
    projectSummaryDraft,
    evolutionSummaryDraft,
    policyNotesDraft,
  ]);
  useEffect(() => {
    let cancelled = false;
    void api.fetchChannelPermissionMode().then((mode) => {
      if (!cancelled) setPermissionMode(mode);
    });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    if (centerTab !== "agents") return;

    const sections = [
      document.getElementById("agents-overview"),
      document.getElementById("agents-role-selection"),
      document.getElementById("agents-practices"),
      document.getElementById("agents-matrix"),
    ].filter((el) => el !== null) as HTMLElement[];

    if (sections.length === 0) return;

    const pageContainer = document.querySelector(".agents-page") as HTMLElement | null;
    if (!pageContainer) return;

    const observer = new IntersectionObserver(
      (entries) => {
        let highestIntersection = 0;
        let visibleSectionId = "agents-overview";

        entries.forEach((entry) => {
          if (entry.isIntersecting && entry.intersectionRatio > highestIntersection) {
            highestIntersection = entry.intersectionRatio;
            visibleSectionId = entry.target.id;
          }
        });

        if (visibleSectionId) {
          setActiveTocSection(visibleSectionId);
        }
      },
      {
        root: pageContainer,
        threshold: [0, 0.1, 0.25, 0.5],
      },
    );

    sections.forEach((section) => observer.observe(section));

    return () => {
      sections.forEach((section) => observer.unobserve(section));
      observer.disconnect();
    };
  }, [centerTab]);

  useEffect(() => {
    const root = document.documentElement;
    const prevKeys = appliedCssVarsRef.current;
    const newKeys = new Set<string>();
    for (const [k, v] of Object.entries(parsedDesignDoc.tokens.colors)) {
      const varName = `--design-color-${k}`;
      root.style.setProperty(varName, v);
      newKeys.add(varName);
    }
    for (const [k, v] of Object.entries(parsedDesignDoc.tokens.spacing)) {
      const varName = `--design-spacing-${k}`;
      root.style.setProperty(varName, v);
      newKeys.add(varName);
    }
    for (const [k, v] of Object.entries(parsedDesignDoc.tokens.rounded)) {
      const varName = `--design-rounded-${k}`;
      root.style.setProperty(varName, v);
      newKeys.add(varName);
    }
    if (parsedDesignDoc.tokens.colors.primary) {
      root.style.setProperty("--akasha-accent", parsedDesignDoc.tokens.colors.primary);
      newKeys.add("--akasha-accent");
    }
    for (const key of prevKeys) {
      if (!newKeys.has(key)) {
        root.style.removeProperty(key);
      }
    }
    appliedCssVarsRef.current = newKeys;
  }, [parsedDesignDoc]);

  const newProjectComposedStack = useMemo(
    () => composeStackString(newStackPresetId, newStackCustomText, newStackAddons),
    [newStackPresetId, newStackCustomText, newStackAddons],
  );

  useEffect(() => {
    let cancelled = false;
    const refresh = async () => {
      const next = await api.fetchDaemonStatus();
      if (!cancelled) { setDaemonStatus(next); setDaemonChecking(false); }
    };
    void refresh();
    const timer = window.setInterval(() => {
      void refresh();
    }, 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [daemonRetry]);

  useEffect(() => {
    setRenameDraft(selectedProject?.name ?? "");
  }, [selectedProject?.id, selectedProject?.name]);

  useEffect(() => {
    setDesignDocText("");
    setDesignDocSnapshot("");
    setDesignMarkdownPreview(false);
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setStackPresetId(STACK_PRESET_NONE);
      setStackCustomText("");
      setStackAddons(emptyStackAddons());
      setGitHeadBranch(null);
      setGitWorktreeClean(null);
      setGitWorktreeLines([]);
      setEvolutionSummaryDraft("");
      setProjectSummaryDraft("");
      setPolicyNotesDraft("");
      setTicketEnforcementModeDraft("off");
      setActiveTicketId(null);
      return;
    }
    let cancelled = false;
    void api
      .getProjectMeta(selectedId)
      .then((m) => {
        if (cancelled) return;
        setGitHeadBranch(m.git_branch ?? null);
        setGitWorktreeClean(m.git_worktree_clean ?? null);
        setGitWorktreeLines(m.git_worktree_lines ?? []);
        setProjectSummaryDraft((m.project_summary ?? "").trim());
        setEvolutionSummaryDraft((m.evolution_summary ?? "").trim());
        setPolicyNotesDraft((m.policy_notes ?? "").trim());
        setTicketEnforcementModeDraft((m.ticket_enforcement_mode ?? "off") as "off" | "soft" | "strict");
        const raw = (m.tech_stack ?? "").trim();
        if (raw) {
          setStackPresetId(STACK_PRESET_CUSTOM);
          setStackCustomText(m.tech_stack ?? "");
          setStackAddons(emptyStackAddons());
        } else {
          setStackPresetId(STACK_PRESET_NONE);
          setStackCustomText("");
          setStackAddons(emptyStackAddons());
        }
      })
      .catch(() => {
        if (!cancelled) {
          setStackPresetId(STACK_PRESET_NONE);
          setStackCustomText("");
          setStackAddons(emptyStackAddons());
          setGitHeadBranch(null);
          setGitWorktreeClean(null);
          setGitWorktreeLines([]);
          setProjectSummaryDraft("");
          setEvolutionSummaryDraft("");
          setPolicyNotesDraft("");
          setTicketEnforcementModeDraft("off");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId) {
      setDashboardLastSyncAt(null);
      setCodeRagStatus(null);
      setCodeRagStatusError(null);
      setCodeRagStatusLoading(false);
      return;
    }
    let cancelled = false;
    setCodeRagStatusLoading(true);
    setCodeRagStatusError(null);
    void api
      .getCodeRagStatus(selectedId)
      .then((s) => {
        if (!cancelled) {
          setCodeRagStatus(s);
          setCodeRagStatusError(null);
        }
      })
      .catch((e) => {
        if (!cancelled) {
          setCodeRagStatus(null);
          setCodeRagStatusError(String(e));
        }
      })
      .finally(() => {
        if (!cancelled) setCodeRagStatusLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId]);

  useEffect(() => {
    if (!selectedId || centerTab !== "dashboard") return;
    let cancelled = false;

    const refreshDashboardData = async () => {
      try {
        const [meta, rag] = await Promise.all([
          api.getProjectMeta(selectedId),
          api.getCodeRagStatus(selectedId),
        ]);
        if (cancelled) return;

        setGitHeadBranch(meta.git_branch ?? null);
        setGitWorktreeClean(meta.git_worktree_clean ?? null);
        setGitWorktreeLines(meta.git_worktree_lines ?? []);
        setProjectSummaryDraft((meta.project_summary ?? "").trim());
        setEvolutionSummaryDraft((meta.evolution_summary ?? "").trim());
        setPolicyNotesDraft((meta.policy_notes ?? "").trim());
        setTicketEnforcementModeDraft((meta.ticket_enforcement_mode ?? "off") as "off" | "soft" | "strict");

        const raw = (meta.tech_stack ?? "").trim();
        if (raw) {
          setStackPresetId(STACK_PRESET_CUSTOM);
          setStackCustomText(meta.tech_stack ?? "");
          setStackAddons(emptyStackAddons());
        } else {
          setStackPresetId(STACK_PRESET_NONE);
          setStackCustomText("");
          setStackAddons(emptyStackAddons());
        }

        setCodeRagStatus(rag);
        setCodeRagStatusError(null);
        setDashboardLastSyncAt(Date.now());

        setProjects((prev) =>
          prev.map((p) =>
            p.id === meta.id
              ? { ...p, name: meta.name || p.name }
              : p,
          ),
        );
      } catch {
        // Silent retry on next poll to avoid noisy UI while dashboard is open.
      }
    };

    void refreshDashboardData();
    const id = window.setInterval(() => {
      void refreshDashboardData();
    }, 10_000);

    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [selectedId, centerTab]);

  const onReindexCodeRag = useCallback(async () => {
    if (!selectedId) return;
    setCodeRagReindexBusy(true);
    setCodeRagStatusError(null);
    setError(null);
    try {
      const s = await api.reindexCodeRag(selectedId);
      setCodeRagStatus(s);
      setStatus(
        `Index code mis à jour : ${s.files_indexed} fichier(s), ${s.chunks_indexed} bloc(s)${s.built_at ? ` (${s.built_at})` : ""}.`,
      );
    } catch (e) {
      setCodeRagStatusError(String(e));
    } finally {
      setCodeRagReindexBusy(false);
    }
  }, [selectedId]);

  useEffect(() => {
    selectedIdRef.current = selectedId;
  }, [selectedId]);

  useEffect(() => {
    if (!pendingProjectBootstrap) return;
    const request = pendingProjectBootstrap;
    setPendingProjectBootstrap(null);
    void (async () => {
      try {
        if (request.brief) {
          const files = await api.listFiles(request.projectId);
          if (!files.includes("src/App.css")) {
            await api.writeRawFile(request.projectId, "src/App.css", baseStyles);
          }
          setStatus("Installation des dépendances du projet Vite…");
          const install = await api.installStudioDeps(request.projectId);
          if (!install.ok && !install.skipped) throw new Error(install.reason ?? "Installation npm impossible");
          if (/localStorage/i.test(request.brief.ticket.description) && !files.includes("src/usePersistentState.ts")) {
            await api.writeRawFile(request.projectId, "src/usePersistentState.ts", persistentStateHook(request.projectId));
          }
          if (isChecklist(request.brief.ticket.description) && !files.includes("src/ChecklistView.tsx")) {
            await api.writeRawFile(request.projectId, "src/ChecklistView.tsx", checklistView);
          }
          if (isBudgetLedger(request.brief.ticket.description) && !files.includes("src/EntryForm.tsx")) {
            await api.writeRawFile(request.projectId, "src/EntryForm.tsx", entryForm);
          }
          const path = "src/test/studio-startup.test.tsx";
          if (files.includes("src/App.tsx") && !files.includes(path)) {
            await api.writeRawFile(request.projectId, path, projectTests(request.brief.ticket.description));
          }
        }
        if (request.server) {
          const files = await api.listFiles(request.projectId);
          const serverFiles = serverProjectFiles(request.server);
          if (Object.keys(serverFiles).some(path => files.includes(path))) throw Error("Fichiers serveur déjà présents");
          for (const [path, content] of Object.entries(serverFiles)) await api.writeRawFile(request.projectId,path,content);
        }
        const acceptance = request.server ? serverAcceptance : frontendAcceptance;
        const direct = request.brief?.phased ? undefined : request.brief;
        const objective = request.server ? serverObjective(request.server) : direct && !isChecklist(direct.ticket.description)
          ? await versionedBrief(direct.message, await api.readRawFile(request.projectId, "src/App.tsx").then(file => file.content).catch(() => undefined))
          : direct?.message;
        const catalog = (request.server || direct) ? await api.getStudioExecutionCatalog().catch(() => null) : null;
        const goal = (request.server || direct) && catalog?.actions && catalog.goals ? {
          objective: objective!,
          criteria: acceptance,
          max_cycles: request.limits.cycles,
          max_seconds: request.limits.seconds,
          max_tokens: request.limits.tokens,
        } : undefined;
        const ticket = request.server && goal ? await api.createStudioTicket(request.projectId,{
          title:"Application serveur — "+request.server.slice(0,75),description:request.server,
          assigned_agent:"studio_fullstack",creation_key:"bootstrap:node-sqlite",
          acceptance_criteria:[{text:request.server},{text:"Vérifier server.mjs (interface HTML intégrée, HTTP et SQLite), package.json et smoke.test.mjs avec npm test."}]
        }) : direct
          ? await api.createStudioTicket(request.projectId, {
              ...direct.ticket,
              ...(goal ? { assigned_agent: "studio_fullstack" } : {}),
            })
          : undefined;
        const { task_id, studio_ticket_id } = await api.sendMessage({
          message: objective ?? [request.message, planningInstructions, ...(request.brief?.phased ? ["[Studio local par étapes v1]"] : [])].join("\n\n"),
          ...(goal ? { studio_action: "goal" as const, studio_goal: goal } : {}),
          ...(ticket ? { studio_ticket_id: ticket.id, studio_acceptance_criteria: acceptance } : {}),
          ...(request.model ? { studio_model: request.model } : {}),
          studio_project_id: request.projectId,
          studio_assigned_agent: goal ? 'studio_fullstack' : ticket?.assigned_agent ?? "studio_project_manager",
          studio_code_mode: request.codeMode,
          studio_ticket_enforcement_mode: request.ticketEnforcementMode,
        });
        saveActiveTask(request.projectId, task_id);
        const firstMessage: ChatMessage = {
          role: "user",
          text: request.message,
          task_id,
          studio_ticket_id: studio_ticket_id ?? undefined,
          task_status: "queued",
        };
        saveChatMessages(request.projectId, [firstMessage]);
        if (selectedIdRef.current !== request.projectId) return;

        pollTaskAbortRef.current?.abort();
        setPendingHumanInput(null);
        setHumanReplyDraft("");
        setTaskTrace({
          id: task_id,
          status: "queued",
          line: "Première demande acceptée — préparation du Kanban…",
          done: false,
        });
        setChat([firstMessage]);
        const controller = new AbortController();
        pollTaskAbortRef.current = controller;
        setStatus("Première tâche lancée");
        await pollTask(task_id, controller.signal, request.projectId);
        // A completed planning task has not implemented the app yet. Let
        // Kanban own its dependency chain and any resulting corrections.
        if (!request.brief || request.brief.phased) return;
        const active = () => !controller.signal.aborted && selectedIdRef.current === request.projectId
          && pollTaskAbortRef.current === controller && !editorDirtyRef.current;
        try {
          let current = task_id;
          for (let attempt = 0; attempt <= 1 && active(); attempt++) {
            const result = await api.getTask(current, controller.signal);
            if (result.status !== "completed" || !active()) return;
            const source = await api.readRawFile(request.projectId, "src/App.tsx");
            if (!source.content || !active()) return;
            const styles = [...source.content.matchAll(/import\s+["']\.\/([\w./-]+\.css)["']/g)];
            const css = await Promise.all(styles.map(async ([, path]) =>
              (await api.readRawFile(request.projectId, "src/" + path)).content ?? ""));
            const issues = frontendIssues(request.brief.ticket.description, source.content, css.join("\n"));
            if (!active()) return;
            if (!issues.length) {
              if (ticket && readyForReview(result.outcome)) {
                const state = await api.getStudioTicket(request.projectId, ticket.id);
                if (active() && state.ticket.status === "in_progress" && state.ticket.related_task_id === current) {
                  await api.patchStudioTicket(request.projectId, ticket.id, {
                    status: "review",
                    description: reviewDescription(state.ticket.description, current, result.outcome),
                  });
                }
              }
              if (active()) setStatus("Contrôle statique terminé. Parcours à vérifier dans l’aperçu.");
              return;
            }
            if (attempt === 1) {
              setError("Contrôle après correction à vérifier : " + issues.join(" "));
              return;
            }
            const correction = ["Délègue à studio_frontend la correction des fichiers concernés. Transmets tous les diagnostics suivants. Relis les fichiers avant modification, sans supprimer les tests.", ...issues,
              "Résumé à respecter : " + request.brief.ticket.description, "Vérifie les tests et le build."].join("\n");
            setStatus("Vérification : correction automatique en cours…");
            const repair = await api.sendMessage({
              message: correction,
              ...(ticket ? {studio_ticket_id: ticket.id} : {}),
              studio_acceptance_criteria: frontendAcceptance,
              studio_project_id: request.projectId,
              studio_assigned_agent: "studio_frontend",
              studio_code_mode: request.codeMode,
              studio_ticket_enforcement_mode: request.ticketEnforcementMode,
              ...(request.model ? { studio_model: request.model } : {}),
            });
            current = repair.task_id;
            if (!active()) return;
            saveActiveTask(request.projectId, current);
            setChat(rows => [...rows, { role: "assistant", text: "Correction automatique demandée\n" + correction,
              studio_ticket_id: repair.studio_ticket_id ?? undefined }]);
            await pollTask(current, controller.signal, request.projectId);
          }
        } catch (error) {
          if (active()) setError("Contrôle de génération interrompu : " + String(error));
        }
      } catch (error) {
        if (selectedIdRef.current !== request.projectId) return;
        setError(`Projet créé, mais la première demande n’a pas pu démarrer : ${String(error)}`);
        setStatus(`Projet « ${request.name} » créé`);
      }
    })();
  }, [pendingProjectBootstrap, pollTask, setChat, setError, setHumanReplyDraft, setPendingHumanInput, setStatus, setTaskTrace]);

  useEffect(() => {
    persistCodeMode(codeMode);
  }, [codeMode]);

  useEffect(() => {
    if (!selectedId || centerTab !== "plan") return;
    let cancelled = false;
    setPlanDocLoading(true);
    void api
      .readRawFile(selectedId, "CODE_STUDIO_PLAN.md")
      .then((raw) => {
        if (cancelled) return;
        const t = raw.content ?? "";
        setPlanDocText(t);
        try {
          const snap = sessionStorage.getItem(`akasha-plan-snap-${selectedId}`);
          if (snap !== null) {
            setPlanDocSnapshot(snap);
          } else {
            setPlanDocSnapshot(t);
            sessionStorage.setItem(`akasha-plan-snap-${selectedId}`, t);
          }
        } catch {
          setPlanDocSnapshot(t);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setPlanDocText("");
          setPlanDocSnapshot("");
        }
      })
      .finally(() => {
        if (!cancelled) setPlanDocLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, centerTab]);

  useEffect(() => {
    const shouldLoadDesignDoc = centerTab === "design" || autoApplyDesign;
    if (!selectedId || !shouldLoadDesignDoc) return;
    let cancelled = false;
    setDesignDocLoading(true);
    void api
      .readRawFile(selectedId, "DESIGN.md")
      .then((raw) => {
        if (cancelled) return;
        const t = raw.content ?? "";
        setDesignDocText(t);
        try {
          const snap = sessionStorage.getItem(`akasha-design-snap-${selectedId}`);
          if (snap !== null) {
            setDesignDocSnapshot(snap);
          } else {
            setDesignDocSnapshot(t);
            sessionStorage.setItem(`akasha-design-snap-${selectedId}`, t);
          }
        } catch {
          setDesignDocSnapshot(t);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setDesignDocText("");
          setDesignDocSnapshot("");
        }
      })
      .finally(() => {
        if (!cancelled) setDesignDocLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [selectedId, centerTab, autoApplyDesign]);

  const toggleStackAddon = useCallback((cat: StackAddonCategoryId, optId: string) => {
    setStackAddons((prev) => {
      const cur = prev[cat];
      const next = cur.includes(optId) ? cur.filter((x) => x !== optId) : [...cur, optId];
      return { ...prev, [cat]: next };
    });
  }, []);

  const toggleNewStackAddon = useCallback((cat: StackAddonCategoryId, optId: string) => {
    setNewStackAddons((prev) => {
      const cur = prev[cat];
      const next = cur.includes(optId) ? cur.filter((x) => x !== optId) : [...cur, optId];
      return { ...prev, [cat]: next };
    });
  }, []);

  const onStackPresetSelect = useCallback(
    (next: string) => {
      if (
        next === STACK_PRESET_CUSTOM &&
        stackPresetId !== STACK_PRESET_CUSTOM &&
        stackPresetId !== STACK_PRESET_NONE
      ) {
        setStackCustomText(composeStackString(stackPresetId, stackCustomText, stackAddons));
      }
      if (next !== STACK_PRESET_CUSTOM && next !== STACK_PRESET_NONE) {
        setStackCustomText("");
      }
      setStackPresetId(next);
    },
    [stackPresetId, stackCustomText, stackAddons],
  );

  const onNewStackPresetSelect = useCallback(
    (next: string) => {
      if (
        next === STACK_PRESET_CUSTOM &&
        newStackPresetId !== STACK_PRESET_CUSTOM &&
        newStackPresetId !== STACK_PRESET_NONE
      ) {
        setNewStackCustomText(
          composeStackString(newStackPresetId, newStackCustomText, newStackAddons),
        );
      }
      if (next !== STACK_PRESET_CUSTOM && next !== STACK_PRESET_NONE) {
        setNewStackCustomText("");
      }
      setNewStackPresetId(next);
    },
    [newStackPresetId, newStackCustomText, newStackAddons],
  );

  const refreshFiles = useCallback(async () => {
    if (!selectedId) return;
    setError(null);
    try {
      const f = await loadFiles();
      if (!f || selectedIdRef.current !== selectedId) return;
      let metaNote = "";
      try {
        const m = await api.getProjectMeta(selectedId);
        setGitHeadBranch(m.git_branch ?? null);
        setGitWorktreeClean(m.git_worktree_clean ?? null);
        setGitWorktreeLines(m.git_worktree_lines ?? []);
      } catch {
        /* ignore */
      }
      if (centerTab === "branches") {
        await refreshGitBranches();
        await refreshGitConflicts();
      }
      if (filePath && f.includes(filePath) && !editorBinary) {
        if (editorDirty) {
          metaNote = " — éditeur non rechargé (fichier modifié localement)";
        } else {
          await reloadOpenFileFromServer();
        }
      }
      setStatus(`Fichiers actualisés${metaNote}`);
    } catch (e) {
      setError(String(e));
    }
  }, [selectedId, filePath, editorBinary, editorDirty, reloadOpenFileFromServer, refreshGitBranches, refreshGitConflicts, centerTab, loadFiles]);

  const refreshWorktrees = useCallback(async () => {
    if (!selectedId) {
      setWorktrees([]);
      return;
    }
    try {
      const rows = await api.listStudioWorktrees(selectedId);
      if (selectedIdRef.current !== selectedId) return;
      setWorktrees(rows);
      setWorktreeNotice(null);
    } catch (error) {
      if (selectedIdRef.current !== selectedId) return;
      setWorktrees([]);
      setWorktreeNotice(String(error));
    }
  }, [selectedId]);

  useEffect(() => { setWorktrees([]); setWorktreeNotice(null); }, [selectedId]);

  useEffect(() => {
    if (!openHeaderMenu) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpenHeaderMenu(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [openHeaderMenu]);

  const onCreateProject = async () => {
    setError(null);
    setStatus("Création du projet…");
    try {
      const name = newProjectName.trim() || "Nouveau projet";
      const stack = newProjectComposedStack.trim();
      const summary = newProjectSummary.trim();
      const selectedModel = executionOptions.model
        ? (JSON.parse(executionOptions.model) as { provider: string; model: string })
        : undefined;
      const p = await api.createProject({
        name,
        ...(stack ? { tech_stack: stack } : {}),
        ...(summary ? { project_summary: summary } : {}),
      });
      await refreshProjects();
      setSelectedId(p.id);
      setCenterTab("dashboard");
      setNewProjectSummary("");
      setNewStackPresetId(STACK_PRESET_NONE);
      setNewStackCustomText("");
      setNewStackAddons(emptyStackAddons());
      setModalCreateOpen(false);
      setStatus(`Projet « ${name} » créé — démarrage de la première demande…`);

      // Keep the original brief in chat, separate from execution instructions.
      const message = buildInitialProjectRequest(name, summary);
      setPendingProjectBootstrap({
        limits: executionOptions,
        server: newStackPresetId==="node_sqlite" && codeMode!=="plan" && !Object.values(newStackAddons).some(items=>items.length) ? summary : undefined,
        brief: localFrontendBrief(summary, newStackPresetId, codeMode,
          newStackAddons.backend.length > 0 || newStackAddons.data.length > 0),
        projectId: p.id,
        name,
        message,
        ...(selectedModel ? { model: selectedModel } : {}),
        codeMode,
        ticketEnforcementMode: ticketEnforcementModeDraft,
      });
    } catch (e) {
      setError(String(e));
      setStatus("");
    }
  };

  const onRenameProject = async () => {
    if (!selectedId) return;
    const n = renameDraft.trim();
    if (!n) {
      setError("Indiquez un nom d’affichage.");
      return;
    }
    setError(null);
    try {
      await api.patchProjectSettings(selectedId, { name: n });
      await refreshProjects();
      setStatus("Nom du projet mis à jour");
    } catch (e) {
      setError(String(e));
    }
  };

  const onSaveTechStack = async () => {
    if (!selectedId) return;
    setError(null);
    const t = composedStack.trim();
    try {
      await api.patchProjectSettings(selectedId, { tech_stack: t.length ? t : null });
      setStatus(t.length ? "Stack technique enregistrée" : "Stack technique effacée");
    } catch (e) {
      setError(String(e));
    }
  };

  const onSaveEvolutionAndPolicy = async () => {
    if (!selectedId) return;
    setError(null);
    try {
      await api.patchProjectSettings(selectedId, {
        project_summary: projectSummaryDraft.trim() ? projectSummaryDraft.trim() : null,
        evolution_summary: evolutionSummaryDraft.trim() ? evolutionSummaryDraft.trim() : null,
        policy_notes: policyNotesDraft.trim() ? policyNotesDraft.trim() : null,
        ticket_enforcement_mode: ticketEnforcementModeDraft,
      });
      setStatus("Résumés produit / évolution et politique enregistrés (réinjectés dans les prochains messages)");
    } catch (e) {
      setError(String(e));
    }
  };

  const onSavePlanFromTab = async () => {
    if (!selectedId) return;
    setError(null);
    try {
      await api.writeRawFile(selectedId, "CODE_STUDIO_PLAN.md", planDocText);
      setPlanDocSnapshot(planDocText);
      syncCodeRagAfterFileChange(selectedId);
      try {
        sessionStorage.setItem(`akasha-plan-snap-${selectedId}`, planDocText);
      } catch { /* quota / private mode — snapshot skipped */ }
      setStatus("CODE_STUDIO_PLAN.md enregistré sur le disque projet");
    } catch (e) {
      setError(String(e));
    }
  };

  const onCreateTicketsFromPlan = useCallback(async () => {
    if (!selectedId) return;
    setError(null);
    try {
      const drafts = extractTicketDraftsFromPlan(planDocText);
      if (drafts.length === 0) {
        setStatus("Aucune tâche détectée dans le plan.");
        return;
      }
      let created = 0;
      for (const d of drafts.slice(0, 30)) {
        await api.createStudioTicket(selectedId, {
          title: d.title,
          description: d.description,
          assigned_agent: agent || "studio_fullstack",
          review_agent: "studio_reviewer",
          requested_by: "plan_import",
        });
        created += 1;
      }
      setStatus(`${created} ticket(s) créés depuis le plan.`);
      setCenterTab("kanban");
    } catch (e) {
      setError(String(e));
    }
  }, [selectedId, planDocText, agent]);

  const downloadTextFile = useCallback((filename: string, content: string) => {
    const blob = new Blob([content], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }, []);

  const onSaveDesignFromTab = async () => {
    if (!selectedId) return;
    setError(null);
    try {
      await api.writeRawFile(selectedId, "DESIGN.md", designDocText);
      setDesignDocSnapshot(designDocText);
      syncCodeRagAfterFileChange(selectedId);
      try {
        sessionStorage.setItem(`akasha-design-snap-${selectedId}`, designDocText);
      } catch { /* quota / private mode — snapshot skipped */ }
      setStatus("DESIGN.md enregistré sur le disque projet");
    } catch (e) {
      setError(String(e));
    }
  };

  const onImportDesignFromDisk = useCallback(() => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = ".md,.txt,text/markdown,text/plain";
    input.onchange = async () => {
      const file = input.files?.[0];
      if (!file) return;
      const text = await file.text();
      const normalized = normalizeDesignDoc(text);
      setDesignDocText(normalized);
      const parsed = parseDesignDoc(normalized);
      setStatus(
        `Design importé depuis ${file.name} — statut: ${parsed.status}, diagnostics: ${parsed.diagnostics.length}`,
      );
    };
    input.click();
  }, []);

  const onExportDesignDoc = useCallback(() => {
    downloadTextFile("DESIGN.md", designDocText);
    setStatus("Export DESIGN.md déclenché");
  }, [designDocText, downloadTextFile]);

  const onExportDesignTokens = useCallback(() => {
    downloadTextFile("DESIGN.tokens.json", designTokensToJson(parsedDesignDoc));
    setStatus("Export DESIGN.tokens.json déclenché");
  }, [downloadTextFile, parsedDesignDoc]);

  const onExportDesignCss = useCallback(() => {
    downloadTextFile("DESIGN.css", designTokensToCss(parsedDesignDoc));
    setStatus("Export DESIGN.css déclenché");
  }, [downloadTextFile, parsedDesignDoc]);

  const onClone = async () => {
    if (!selectedId || !cloneUrl.trim()) return;
    setError(null);
    setStatus("Clonage du dépôt…");
    try {
      await api.gitClone(selectedId, cloneUrl.trim());
      const f = await api.listFiles(selectedId);
      setFiles(f);
      setStatus("Clone terminé — fichiers actualisés");
    } catch (e) {
      setError(String(e));
      setStatus("");
    }
  };

  const onCheckoutBranch = useCallback(async (branch: string) => {
    if (!selectedId) return;
    setError(null);
    try {
      await api.checkoutGitBranch(selectedId, branch);
      setStatus(`Branche active: ${branch}`);
      await refreshFiles();
      await refreshGitBranches();
    } catch (e) {
      setError(String(e));
    }
  }, [selectedId, refreshFiles, refreshGitBranches]);

  const onCompareBranches = useCallback(async () => {
    if (!selectedId || !gitCompareBase || !gitCompareTarget) return;
    setError(null);
    try {
      const compare = await api.compareGitBranches(selectedId, gitCompareBase, gitCompareTarget);
      setGitCompareResult(compare);
    } catch (e) {
      setError(String(e));
      setGitCompareResult(null);
    }
  }, [selectedId, gitCompareBase, gitCompareTarget]);

  const onMergeBranches = useCallback(async () => {
    if (!selectedId || !gitCompareBase || !gitCompareTarget || !gitCompareResult) return;
    if (!window.confirm(`Fusionner ${gitCompareTarget} dans ${gitCompareBase} ? ${gitCompareResult.files_changed} fichiers concernés. Cette opération modifie la branche cible.`)) return;
    setError(null);
    try {
      const result = await api.mergeGitBranches(selectedId, gitCompareTarget, gitCompareBase);
      setStatus(result.message || "Merge effectué");
      setGitCompareResult(null);
      await refreshGitBranches();
      await refreshFiles();
      await refreshGitConflicts();
    } catch (e) {
      setError(String(e));
      await refreshGitConflicts();
    }
  }, [selectedId, gitCompareBase, gitCompareTarget, gitCompareResult, refreshFiles, refreshGitConflicts, refreshGitBranches]);

  const onAbortMerge = useCallback(async () => {
    if (!selectedId) return;
    setError(null);
    try {
      if (!window.confirm("Annuler la fusion ? Les résolutions de conflit non enregistrées seront perdues.")) return;
      await api.abortGitMerge(selectedId);
      setStatus("Merge annulé");
      await refreshGitConflicts();
      await refreshFiles();
    } catch (e) {
      setError(String(e));
    }
  }, [selectedId, refreshGitConflicts, refreshFiles]);

  const onNewEvolution = async () => {
    if (!selectedId) {
      setError("Sélectionnez d’abord un projet avant de créer une branche d’évolution.");
      return;
    }
    setError(null);
    setStatus("Création de la branche d’évolution…");
    try {
      const r = await api.createEvolution(selectedId, evoLabel || undefined);
      setSelectedEvoId(r.evolution_id);
      const evo = await api.listEvolutions(selectedId);
      setEvolutions(evo);
      setEvoLabel("");
      setStatus(`Branche créée : ${r.branch}`);
    } catch (e) {
      setError(String(e));
      setStatus("");
    }
  };

  useEffect(() => {
    if (!selectedId || (centerTab !== "cockpit" && centerTab !== "branches")) return;
    void refreshWorktrees();
  }, [selectedId, centerTab, refreshWorktrees]);

  useEffect(() => {
    if (centerTab !== "docs") {
      // Clear any prior fetch error so navigating back will retry.
      setUserGuideError(null);
      return;
    }
    if (userGuideDoc.trim()) return;
    if (userGuideError) return;  // fetch already failed this tab visit; guard cleared on tab exit
    let cancelled = false;
    setUserGuideLoading(true);
    setUserGuideError(null);
    void fetch("/docs/USER_GUIDE.md")
      .then(async (res) => {
        if (!res.ok) throw new Error(`Unable to load documentation (${res.status})`);
        return res.text();
      })
      .then((text) => {
        if (cancelled) return;
        setUserGuideDoc(text);
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setUserGuideError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setUserGuideLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [centerTab, userGuideDoc, userGuideError]);

  const onRegeneratePlan = useCallback(async () => {
    if (!selectedId) return;
    const msg = `[Tâche Code Studio — plan projet (réinitialisation / complétion)]
Le plan doit suivre le **gabarit fixe** à sections : **Titre** (ligne \`# Titre : …\`), **Description**, **Scope**, **Stack**, **Structure du projet**, **Commandes**, **Fichiers hors scope**, **Demandes d'évolutions utilisateur par phase**, **Recommandations**, **Todos**, **Informations complémentaires** (conserver ces titres \`## …\` et cet ordre).
1) \`read_file workspace:/CODE_STUDIO_PLAN.md\` si le fichier existe.
2) Si le fichier existe : **fusionner** — compléter ou corriger section par section à partir du dépôt ; **ne pas** réécrire tout le document si le contenu est déjà structuré : préserver les sections encore pertinentes et l’historique utile (lignes datées dans *Informations complémentaires* ou *Demandes d'évolutions…*).
3) Si le fichier est absent : le créer avec le gabarit complet (placeholders acceptés) en synthétisant fichiers, stack et scripts réels.
4) Ne pas inventer de fonctionnalités absentes du code. Réécriture intégrale **uniquement** si le fichier est vide ou totalement hors gabarit sans sections exploitables.`;
    setError(null);
    pollTaskAbortRef.current?.abort();
    setPendingHumanInput(null);
    setHumanReplyDraft("");
    setTaskTrace(null);
    try {
      const acc = api.parseStudioAcceptanceCriteriaInput(acceptanceCriteriaDraft);
      const { task_id } = await api.sendMessage({
        message: msg,
        studio_project_id: selectedId,
        studio_assigned_agent: agent || undefined,
        studio_evolution_id: selectedEvoId ?? undefined,
        studio_evolution_branch: activeBranch ?? undefined,
        studio_code_mode: codeMode,
        studio_policy_hint: policyHintOneShot.trim() || undefined,
        studio_delegate_single_level: delegateSingleLevel || undefined,
        studio_design_hint: autoApplyDesign ? designHint || undefined : undefined,
        studio_design_doc: autoApplyDesign ? designDocText.trim() || undefined : undefined,
        ...(acc !== undefined ? { studio_acceptance_criteria: acc } : {}),
        ...(activeTicketId ? { studio_ticket_id: activeTicketId } : {}),
        studio_ticket_enforcement_mode: ticketEnforcementModeDraft,
        incognito: chatIncognito || undefined,
      });
      setChat((c) => [...c, { role: "user", text: msg, task_id }]);
      setPolicyHintOneShot("");
      const ac = new AbortController();
      pollTaskAbortRef.current = ac;
      setTaskTrace({
        id: task_id,
        status: "queued",
        line: "Régénération du plan…",
        done: false,
        progressChips: undefined,
      });
      saveActiveTask(selectedId, task_id);
      void pollTask(task_id, ac.signal, selectedId);
    } catch (e) {
      setError(String(e));
    }
  }, [
    selectedId,
    agent,
    selectedEvoId,
    activeBranch,
    pollTask,
    codeMode,
    policyHintOneShot,
    delegateSingleLevel,
    autoApplyDesign,
    designHint,
    designDocText,
    acceptanceCriteriaDraft,
  ]);

  const onRegenerateDesign = useCallback(async (forceRecreateFromProjectStyle = false) => {
    if (!selectedId) return;
    const msg = `[Tâche Code Studio — DESIGN.md (${forceRecreateFromProjectStyle ? "recréation depuis style projet" : "réinitialisation / complétion"})]
Produire ou mettre à jour DESIGN.md pour qu'il respecte **exactement** le gabarit Code Studio ci-dessous (pas un article markdown générique ni un document de design “libre”).

Language requirement: the DESIGN.md file MUST be written in English only (headings, rationale, component notes, and usage guidance).

${DESIGN_DOC_AGENT_STRUCTURE_SPEC_EN}

Procédure:
1) Lire \`workspace:/DESIGN.md\` si présent.
2) Si DESIGN.md est absent ou recréation forcée depuis le dépôt: extraire **uniquement** ce qui est observable dans le code — en priorité \`index.css\`, \`*.css\`, \`tailwind.config.*\`, thème/tokens, variables CSS (\`--*\`), composants UI clés. Ne pas inventer de styles absents du code.
3) Si DESIGN.md existe déjà (et pas de recréation forcée): fusionner sans perdre la prose utile ; conserver les tokens YAML valides ; réaligner la structure sur le gabarit si nécessaire.
4) Vérifier cohérence: \`name\`, \`colors\`, \`typography\` (objets imbriqués YAML), \`rounded\`/\`spacing\` si présents dans le code, sections \`##\` canoniques dans l'ordre indiqué dans le bloc anglais.
5) Écrire ou mettre à jour **uniquement** \`workspace:/DESIGN.md\` (pas d'autres fichiers pour cette tâche sauf lecture).`;
    setError(null);
    pollTaskAbortRef.current?.abort();
    setPendingHumanInput(null);
    setHumanReplyDraft("");
    setTaskTrace(null);
    try {
      const oneShotPolicy = [
        policyHintOneShot.trim(),
        forceRecreateFromProjectStyle
          ? "Priorité: recréer DESIGN.md depuis les styles du dépôt actuel (pas de style inventé)."
          : "",
        "Règle obligatoire: DESIGN.md doit rester entièrement en anglais.",
        "Structure obligatoire: suivre le bloc « Mandatory file shape (Code Studio DESIGN.md) » du message utilisateur (YAML + ordre des sections ##, titres acceptés inclus).",
      ]
        .filter(Boolean)
        .join("\n");
      const regenerateDesignHint = [DESIGN_DOC_AGENT_STUDIO_HINT_COMPACT_EN, designHint.trim()]
        .filter(Boolean)
        .join("\n\n");
      const acc = api.parseStudioAcceptanceCriteriaInput(acceptanceCriteriaDraft);
      const { task_id } = await api.sendMessage({
        message: msg,
        studio_project_id: selectedId,
        studio_assigned_agent: agent || undefined,
        studio_evolution_id: selectedEvoId ?? undefined,
        studio_evolution_branch: activeBranch ?? undefined,
        studio_code_mode: codeMode,
        studio_policy_hint: oneShotPolicy || undefined,
        studio_delegate_single_level: delegateSingleLevel || undefined,
        studio_design_hint: regenerateDesignHint || undefined,
        studio_design_doc: designDocText.trim() || undefined,
        ...(acc !== undefined ? { studio_acceptance_criteria: acc } : {}),
        ...(activeTicketId ? { studio_ticket_id: activeTicketId } : {}),
        studio_ticket_enforcement_mode: ticketEnforcementModeDraft,
        incognito: chatIncognito || undefined,
      });
      setChat((c) => [...c, { role: "user", text: msg, task_id }]);
      setPolicyHintOneShot("");
      const ac = new AbortController();
      pollTaskAbortRef.current = ac;
      setTaskTrace({
        id: task_id,
        status: "queued",
        line: "Régénération du design…",
        done: false,
        progressChips: undefined,
      });
      saveActiveTask(selectedId, task_id);
      void pollTask(task_id, ac.signal, selectedId);
    } catch (e) {
      setError(String(e));
    }
  }, [
    selectedId,
    agent,
    selectedEvoId,
    activeBranch,
    pollTask,
    codeMode,
    policyHintOneShot,
    delegateSingleLevel,
    designDocText,
    autoApplyDesign,
    designHint,
    acceptanceCriteriaDraft,
  ]);

  const onSendChat = async () => {
    const text = chatInput.trim();
    if (!text || !selectedId || chatSendLock.current) return;
    chatSendLock.current = true;
    setChatSendBusy(true);
    setError(null);
    const queued =
      chatDeliveryMode !== "immediate" && activeTask !== null;
    try {
      const acc = includeCriteriaOnSend
        ? api.parseStudioAcceptanceCriteriaInput(acceptanceCriteriaDraft)
        : undefined;
      if(runningProject===selectedId)throw Error('Génération autonome en cours dans ce projet.')
      if(autoMode || /^\/autonome\s/i.test(text)){
        if(codeMode==='plan'||agent==='studio_planner'||agent==='studio_reviewer')throw Error('Choisissez le mode de modification et un agent de développement pour créer une application.')
        if(executionOptions.model)throw Error('Sélectionnez Automatique pour utiliser le moteur autonome Ollama local.')
        if(activeTask || chatIncognito)throw Error('Le mode autonome nécessite une conversation sans tâche active, hors navigation privée.')
        const brief=text.replace(/^\/autonome\s+/i,'')
        const job=await startRun(selectedId,{brief:brief+(includeCriteriaOnSend?'\n'+acceptanceCriteriaDraft:'')})
        if(selectedIdRef.current===selectedId){
          setChat(rows=>[...rows,{role:'user',text,studio_ticket_id:job.ticketId},{role:'assistant',text:'Génération autonome lancée. Suivi dans le Kanban.',studio_ticket_id:job.ticketId}])
          setChatInput('')
          setAutoMode(false)
        }
        return
      }
      const parsed = parseStudioAction(text);
      if (queued && parsed.action) throw new Error("Lancez cette action dans une nouvelle tâche après l’arrêt de la tâche active.");
      if (parsed.action || (!queued && executionOptions.model)) {
        const catalog = await api.getStudioExecutionCatalog();
        if (!catalog.actions || (parsed.action === "goal" && !catalog.goals)) throw new Error("Cette action nécessite une mise à jour du daemon.");
      }
      if (parsed.action === "goal" && executionOptions.criterionKind === "file_exists" && (!executionOptions.criterionPath.trim() || /(^[\\/]|(^|[\\/])\.\.([\\/]|$)|:)/.test(executionOptions.criterionPath))) throw new Error("Choisissez un fichier attendu relatif au projet, sans traversée de dossier.");
      let goalCriterion: api.StudioAcceptanceCriterion | undefined;
      if (parsed.action === "goal") {
        if (executionOptions.criterionKind === "file_exists") goalCriterion = { id: "goal-file", text: `Présence de ${executionOptions.criterionPath}`, kind: "file_exists", path: executionOptions.criterionPath };
        else {
          const commandHint = 'Saisissez les arguments de la commande en JSON, par exemple ["npm","test"].';
          let argv: unknown;
          try { argv = JSON.parse(executionOptions.verifyArgv); } catch { throw new Error(commandHint); }
          if (!Array.isArray(argv) || !argv.length || !argv.every(value => typeof value === "string" && value.trim().length > 0)) throw new Error(commandHint);
          goalCriterion = { id: "goal-command", text: `Commande de vérification : ${argv.join(" ")}`, kind: "command_ok", argv };
        }
      }
      const expanded = includeFileRefs ? await api.expandAtFileRefs(selectedId, parsed.prompt) : parsed.prompt;
      const { task_id, studio_ticket_id } = await api.sendMessage({
        message: expanded,
        ...(!queued && executionOptions.model ? { studio_model: JSON.parse(executionOptions.model) as { provider: string; model: string } } : {}),
        ...(parsed.action ? { studio_action: parsed.action } : {}),
        ...(parsed.action === "goal" ? { studio_goal: { objective: parsed.prompt, criteria: { criteria: [goalCriterion!] }, max_cycles: executionOptions.cycles, max_seconds: executionOptions.seconds, max_tokens: executionOptions.tokens } } : {}),
        ...(queued && activeTask
          ? {
              message_delivery_mode: chatDeliveryMode,
              queue_mode: chatDeliveryMode,
              target_task_id: activeTask.id,
            }
          : {}),
        studio_project_id: selectedId,
        studio_assigned_agent: agent || undefined,
        studio_evolution_id: selectedEvoId ?? undefined,
        studio_evolution_branch: activeBranch ?? undefined,
        studio_code_mode: codeMode,
        studio_policy_hint: includePolicyOnSend ? policyHintOneShot.trim() || undefined : undefined,
        studio_delegate_single_level: delegateSingleLevel || undefined,
        studio_design_hint: includeDesignOnSend && autoApplyDesign ? designHint || undefined : undefined,
        studio_design_doc: includeDesignOnSend && autoApplyDesign ? designDocText.trim() || undefined : undefined,
        ...(acc !== undefined ? { studio_acceptance_criteria: acc } : {}),
        ...(activeTicketId ? { studio_ticket_id: activeTicketId } : {}),
        studio_ticket_enforcement_mode: ticketEnforcementModeDraft,
        incognito: chatIncognito || undefined,
      });
      if (!queued) saveActiveTask(selectedId, task_id);
      if (selectedIdRef.current !== selectedId) return;
    if (!queued) {
      pollTaskAbortRef.current?.abort();
      setPendingHumanInput(null);
      setHumanReplyDraft("");
      setTaskTrace(null);
    }
      setChatInput(current => current.trim() === text ? "" : current);
      if (queued && activeTask) {
        setChat((c) => [
          ...c,
          {
            role: "user",
            text: `[${chatDeliveryMode}] ${text}`,
            task_id: activeTask.id,
            studio_ticket_id: studio_ticket_id ?? undefined,
          },
        ]);
        return;
      }
      setChat((c) => [...c, { role: "user", text, task_id, studio_ticket_id: studio_ticket_id ?? undefined, task_status: "queued",
        acceptance_criteria: redactSecrets([goalCriterion?.text, includeCriteriaOnSend ? acceptanceCriteriaDraft.trim() : null].filter(Boolean).join("\n")) || undefined,
        git_branch: activeBranch || gitHeadBranch || undefined }]);
      setPolicyHintOneShot("");
      const ac = new AbortController();
      pollTaskAbortRef.current = ac;
      setTaskTrace({
        id: task_id,
        status: "queued",
        line: "Requête acceptée par le daemon — démarrage…",
        done: false,
        progressChips: undefined,
      });
      void pollTask(task_id, ac.signal, selectedId);
    } catch (e) {
      if (selectedIdRef.current === selectedId) setError(String(e));
    } finally {
      chatSendLock.current = false;
      setChatSendBusy(false);
    }
  };

  const onLaunchTicket = useCallback((ticket: api.StudioTicket) => {
    const intro = [
      `Ticket #${ticket.id}: ${ticket.title}`,
      ticket.description ? `Description: ${ticket.description}` : "",
      `Assigned agent: ${ticket.assigned_agent}`,
      `Review agent: ${ticket.review_agent}`,
      "Objectif: implémenter la tâche puis laisser le ticket en review.",
    ]
      .filter(Boolean)
      .join("\n");
    setActiveTicketId(ticket.id);
    setAgent(ticket.assigned_agent || agent);
    setChatInput(intro);
    setMainSplit("chat");
  }, [agent]);

  const onOpenForkDialog = useCallback((index: number, msg: ChatMessage) => {
    if (!msg.task_id) return;
    setForkDialog({
      open: true,
      index,
      parentTaskId: msg.task_id,
      sourceText: msg.text,
    });
    setForkInitialInstruction(msg.text);
  }, []);

  const onCreateFork = useCallback(async () => {
    if (!selectedId || !forkDialog) return;
    const text = forkInitialInstruction.trim();
    if (!text) return;
    setError(null);
    pollTaskAbortRef.current?.abort();
    setPendingHumanInput(null);
    setHumanReplyDraft("");
    setTaskTrace(null);
    try {
      const acc = api.parseStudioAcceptanceCriteriaInput(acceptanceCriteriaDraft);
      const { task_id } = await api.sendMessage({
        message: text,
        studio_project_id: selectedId,
        studio_assigned_agent: agent || undefined,
        studio_evolution_id: selectedEvoId ?? undefined,
        studio_evolution_branch: activeBranch ?? undefined,
        studio_code_mode: codeMode,
        studio_policy_hint: policyHintOneShot.trim() || undefined,
        studio_delegate_single_level: delegateSingleLevel || undefined,
        studio_design_hint: autoApplyDesign ? designHint || undefined : undefined,
        studio_design_doc: autoApplyDesign ? designDocText.trim() || undefined : undefined,
        fork_from_task_id: forkDialog.parentTaskId,
        fork_after_message_index: forkDialog.index,
        ...(acc !== undefined ? { studio_acceptance_criteria: acc } : {}),
        ...(activeTicketId ? { studio_ticket_id: activeTicketId } : {}),
        studio_ticket_enforcement_mode: ticketEnforcementModeDraft,
        incognito: chatIncognito || undefined,
      });
      setChat((c) => [
        ...c,
        {
          role: "user",
          text: `[Fork depuis #${forkDialog.index + 1}] ${text}`,
          task_id,
          fork_parent_task_id: forkDialog.parentTaskId,
          fork_cut_index: forkDialog.index,
        },
      ]);
      setForkDialog(null);
      setForkInitialInstruction("");
      const ac = new AbortController();
      pollTaskAbortRef.current = ac;
      setTaskTrace({
        id: task_id,
        status: "queued",
        line: `Nouvelle branche créée depuis #${forkDialog.index + 1} — démarrage…`,
        done: false,
        progressChips: undefined,
      });
      saveActiveTask(selectedId, task_id);
      void pollTask(task_id, ac.signal, selectedId);
    } catch (e) {
      setError(String(e));
    }
  }, [
    selectedId,
    forkDialog,
    forkInitialInstruction,
    agent,
    selectedEvoId,
    activeBranch,
    pollTask,
    codeMode,
    policyHintOneShot,
    delegateSingleLevel,
    autoApplyDesign,
    designHint,
    designDocText,
    acceptanceCriteriaDraft,
  ]);

  const onSubmitHumanReply = useCallback(async () => {
    if (!pendingHumanInput) return;
    let text = humanReplyDraft.trim();
    if (!text) return;
    const refusal = looksLikeStructuredRefusal(text);
    let nextStreak = refusal ? humanRefusalStreak + 1 : 0;
    if (refusal && nextStreak >= 3) {
      text = `${text}\n\n[Note interface Code Studio] Refus répétés : merci de poser une question précise à l'utilisateur ou de proposer une marche alternative (ne pas réessayer la même action sans nouveau contexte).`;
      nextStreak = 0;
    }
    setHumanRefusalStreak(nextStreak);
    setHumanReplyBusy(true);
    setError(null);
    try {
      await api.postTaskHumanReply(pendingHumanInput.taskId, text, pendingHumanInput.requestId);
      const tid = pendingHumanInput.taskId;
      setPendingHumanInput(null);
      setHumanReplyDraft("");
      const ac = new AbortController();
      pollTaskAbortRef.current = ac;
      setTaskTrace({
        id: tid,
        status: "running",
        line: "Réponse enregistrée — reprise de la tâche…",
        done: false,
      });
      void pollTask(tid, ac.signal, selectedId);
    } catch (e) {
      if (e instanceof api.HumanReplyConflictError) {
        const fresh = await api.getTaskHumanInput(pendingHumanInput.taskId).catch(() => null);
        setPendingHumanInput(fresh ? { taskId: pendingHumanInput.taskId, requestId: fresh.request_id, question: fresh.question, context: fresh.context, choices: fresh.choices } : null);
        setHumanReplyDraft("");
      }
      setError(String(e));
    } finally {
      setHumanReplyBusy(false);
    }
  }, [pendingHumanInput, humanReplyDraft, pollTask, selectedId, humanRefusalStreak]);

  const agentHint = useMemo(() => {
    const opt = AGENT_OPTIONS.find((o) => o.value === agent);
    if (!opt) return "";
    if (agent === "studio_scaffold") {
      const stack = composedStack.trim();
      if (stack) {
        const s = stack.length > 320 ? `${stack.slice(0, 320)}…` : stack;
        return `Structure minimale alignée sur la stack enregistrée : ${s}`;
      }
      return opt.hint;
    }
    return opt.hint;
  }, [agent, composedStack]);

  const applyUiSuggestedAction = useCallback(
    (action: string | undefined, taskId?: string) => {
      if (!action) return;
      switch (action) {
        case "open_editor":
          setCenterTab("editor");
          setMainSplit("balanced");
          break;
        case "open_preview":
          setCenterTab("preview");
          setMainSplit("balanced");
          break;
        case "open_design":
          setCenterTab("design");
          setMainSplit("balanced");
          break;
        case "focus_model_selector": {
          const selector = document.querySelector<HTMLSelectElement>(
            '[aria-label="Modèle de la tâche"]',
          );
          selector?.scrollIntoView({ block: "center", behavior: "smooth" });
          selector?.focus();
          break;
        }
        case "refresh_files":
          void refreshFiles();
          break;
        case "resume_task":
        case "retry_compacted_context":
          if (!taskId || compactRetryTaskId) return;
          setCompactRetryTaskId(taskId);
          setError(null);
          void api.resumeTask(taskId)
            .then(() => {
              setStatus("Reprise de la tâche depuis son checkpoint…");
              resumeTaskTracking(taskId);
            })
            .catch((reason: unknown) => setError(`Reprise impossible : ${String(reason)}`))
            .finally(() => setCompactRetryTaskId(null));
          break;
        default:
          break;
      }
    },
    [compactRetryTaskId, refreshFiles, resumeTaskTracking],
  );

  /** Merges two event arrays: deduplicates by id when available; otherwise keeps all events using positional keys. */
  const mergeTaskEvents = useCallback(
    (base: api.TaskEventEntry[], incoming: api.TaskEventEntry[]): api.TaskEventEntry[] => {
      const byKey = new Map<string, api.TaskEventEntry>();
      // Base (polling snapshot): preserve all events. Use id as key when available so SSE can dedup against it.
      for (let i = 0; i < base.length; i++) {
        const ev = base[i];
        const k = ev.id
          ? `id:${ev.id}::${ev.task_id ?? ""}`
          : `base:${i}::${ev.event_type}::${ev.at}::${ev.task_id ?? ""}`;
        byKey.set(k, ev);
      }
      // Incoming (SSE snapshot): dedup by id against base; otherwise keep all positionally.
      for (let i = 0; i < incoming.length; i++) {
        const ev = incoming[i];
        const k = ev.id
          ? `id:${ev.id}::${ev.task_id ?? ""}`
          : `sse:${i}::${ev.event_type}::${ev.at}::${ev.task_id ?? ""}`;
        byKey.set(k, ev);
      }
      return Array.from(byKey.values()).sort((a, b) => a.at.localeCompare(b.at));
    },
    [],
  );

  const onOpenTaskDetailModal = useCallback(async (taskId: string) => {
    setTaskDetailForId(taskId);
    setTaskDetailLoading(true);
    setTaskDetailError(null);
    setTaskDetailPayload(null);
    setTaskDetailLiveMode(null);
    taskDetailLiveSnapshotRef.current = null;
    try {
      const [task, events] = await Promise.all([api.getTask(taskId), api.getTaskEvents(taskId)]);
      // Merge with any live events that arrived while the initial fetch was in flight.
      const liveSnapshot: api.TaskEventEntry[] | null = taskDetailLiveSnapshotRef.current;
      taskDetailLiveSnapshotRef.current = null;
      const merged = liveSnapshot ? mergeTaskEvents(events, liveSnapshot) : events;
      setTaskDetailPayload({ task, events: merged });
    } catch (e) {
      setTaskDetailError(String(e));
    } finally {
      setTaskDetailLoading(false);
    }
  }, []);

  useEffect(() => {
    if (!taskDetailForId) {
      setTaskDetailLiveMode(null);
      return;
    }
    let closed = false;
    // Track the current delivery mode: polling delivers full ordered snapshots (replace), while
    // SSE provides deduplicated incremental events (merge). Keeping them separate avoids
    // accumulating id-less duplicate rows each time a polling tick delivers a new full snapshot.
    let currentMode: "sse" | "polling" = "polling";
    const sub = api.subscribeTaskEventsLive(
      taskDetailForId,
      (liveEvents) => {
        if (closed) return;
        setTaskDetailPayload((prev) => {
          if (!prev) {
            // Initial fetch not yet complete — buffer so it can be merged on arrival.
            taskDetailLiveSnapshotRef.current = liveEvents;
            return prev;
          }
          // Polling delivers full snapshots: replace to avoid accumulating id-less duplicates.
          // SSE accumulates deduplicated incremental events: merge to preserve any that arrived
          // before the modal's initial fetch completed.
          if (currentMode === "polling") {
            return { ...prev, events: liveEvents };
          }
          return { ...prev, events: mergeTaskEvents(prev.events, liveEvents) };
        });
      },
      {
        pollIntervalMs: 1800,
        preferSse: true,
        onModeChange: (m) => {
          currentMode = m;
          setTaskDetailLiveMode(m);
        },
      },
    );
    currentMode = sub.mode;
    setTaskDetailLiveMode(sub.mode);

    const statusTimer = window.setInterval(() => {
      void api
        .getTask(taskDetailForId)
        .then((task) => {
          if (closed) return;
          setTaskDetailPayload((prev) =>
            prev ? { ...prev, task } : { task, events: [] },
          );
        })
        .catch(() => {
          /* keep current detail snapshot */
        });
    }, 1800);

    return () => {
      closed = true;
      sub.close();
      window.clearInterval(statusTimer);
    };
  }, [taskDetailForId]);

  const onFixDesignDiagnostics = useCallback(async () => {
    if (!selectedId) return;
    const problems = parsedDesignDoc.diagnostics
      .filter((d) => d.severity === "error" || d.severity === "warning")
      .map((d) => `- [${d.severity}] ${d.path}: ${d.message}`)
      .join("\n");
    const msg = `[Tâche Code Studio — corriger DESIGN.md (diagnostics)]
Les diagnostics suivants doivent être corrigés **uniquement** en éditant \`workspace:/DESIGN.md\` (respecter le contrat Design Code Studio : YAML + sections ## en anglais) :

${problems}

Ne modifie aucun autre fichier pour cette tâche sauf lecture pour contexte.`;
    setError(null);
    pollTaskAbortRef.current?.abort();
    setPendingHumanInput(null);
    setHumanReplyDraft("");
    setTaskTrace(null);
    try {
      const acc = api.parseStudioAcceptanceCriteriaInput(acceptanceCriteriaDraft);
      const { task_id } = await api.sendMessage({
        message: msg,
        studio_project_id: selectedId,
        studio_assigned_agent: agent || undefined,
        studio_evolution_id: selectedEvoId ?? undefined,
        studio_evolution_branch: activeBranch ?? undefined,
        studio_code_mode: codeMode,
        studio_policy_hint: policyHintOneShot.trim() || undefined,
        studio_delegate_single_level: delegateSingleLevel || undefined,
        studio_design_hint: autoApplyDesign ? designHint || undefined : undefined,
        studio_design_doc: autoApplyDesign ? designDocText.trim() || undefined : undefined,
        ...(acc !== undefined ? { studio_acceptance_criteria: acc } : {}),
        ...(activeTicketId ? { studio_ticket_id: activeTicketId } : {}),
        studio_ticket_enforcement_mode: ticketEnforcementModeDraft,
      });
      setChat((c) => [...c, { role: "user", text: msg, task_id }]);
      setPolicyHintOneShot("");
      const ac = new AbortController();
      pollTaskAbortRef.current = ac;
      setTaskTrace({
        id: task_id,
        status: "queued",
        line: "Correction DESIGN.md (diagnostics)…",
        done: false,
        progressChips: undefined,
      });
      saveActiveTask(selectedId, task_id);
      void pollTask(task_id, ac.signal, selectedId);
    } catch (e) {
      setError(String(e));
    }
  }, [
    selectedId,
    agent,
    selectedEvoId,
    activeBranch,
    pollTask,
    codeMode,
    policyHintOneShot,
    delegateSingleLevel,
    autoApplyDesign,
    designHint,
    designDocText,
    parsedDesignDoc.diagnostics,
    acceptanceCriteriaDraft,
  ]);

  const codeRagBadgeTitle = useMemo(() => {
    if (codeRagStatusLoading) return "Chargement de l’état d’index…";
    if (codeRagStatusError) return codeRagStatusError;
    if (!codeRagStatus) return "";
    const { files_indexed, chunks_indexed, built_at, status } = codeRagStatus;
    return `État : ${status}. Fichiers indexés : ${files_indexed}, blocs : ${chunks_indexed}.${built_at ? ` Dernière construction : ${built_at}.` : ""}`;
  }, [codeRagStatus, codeRagStatusError, codeRagStatusLoading]);

  const codeRagBadgeVariant = useMemo(() => {
    if (!codeRagStatus) return "ready" as const;
    if (codeRagStatus.status === "absent") return "absent" as const;
    if (codeRagStatus.stale || codeRagStatus.status === "stale") return "stale" as const;
    return "ready" as const;
  }, [codeRagStatus]);

  const appMainClass =
    "app-main app-main--" +
    (mainSplit === "balanced" ? "balanced" : mainSplit === "center" ? "center-max" : "chat-max");
  const appClass = `app ${uiDensity === "compact" ? "app--density-compact" : ""} ${!sidebarOpen ? "app--sidebar-collapsed" : ""}`;

  const designHasFixableDiagnostics = useMemo(
    () =>
      parsedDesignDoc.diagnostics.some((d) => d.severity === "error" || d.severity === "warning"),
    [parsedDesignDoc.diagnostics],
  );

  useEffect(() => {
    if (!taskDetailForId) return;
    setTaskDetailTab("events");
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setTaskDetailForId(null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [taskDetailForId]);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", uiTheme);
    document.documentElement.setAttribute("data-density", uiDensity === "compact" ? "compact" : "comfortable");
    saveTheme(uiTheme);
  }, [uiTheme, uiDensity]);

  useEffect(() => {
    try { window.localStorage.setItem("studio.uiDensity", uiDensity); } catch { /* quota / private mode */ }
  }, [uiDensity]);

  useEffect(() => {
    try { window.localStorage.setItem("studio.chatOptionsOpen", chatOptionsOpen ? "1" : "0"); } catch { /* quota / private mode */ }
  }, [chatOptionsOpen]);

  useEffect(() => {
    try { window.localStorage.setItem("studio.chatSuggestionsOpen", chatSuggestionsOpen ? "1" : "0"); } catch { /* quota / private mode */ }
  }, [chatSuggestionsOpen]);

  useEffect(() => {
    try { window.localStorage.setItem("studio.buildLogOpen", buildLogOpen ? "1" : "0"); } catch { /* quota / private mode */ }
  }, [buildLogOpen]);

  useEffect(() => {
    try { window.localStorage.setItem(CENTER_TAB_STORAGE_KEY, centerTab); } catch { /* quota / private mode */ }
  }, [centerTab]);

  useEffect(() => {
    try { window.localStorage.setItem("akasha-studio-sidebar-open", sidebarOpen ? "1" : "0"); } catch { /* quota / private mode */ }
  }, [sidebarOpen]);

  const handleSidebarToggle = (open: boolean) => {
    setSidebarOpen(open);
  };

  useEffect(() => {
    if (modalCreateOpen || modalLoadOpen || deleteProjectDialog) setWorkspaceToolsOpen(false);
  }, [modalCreateOpen, modalLoadOpen, deleteProjectDialog]);

  const handleSidebarTabSelect = (tab: CenterTab) => {
    setCenterTab(tab);
    if (window.innerWidth <= 900) setSidebarOpen(false);
    if (mainSplit === "chat") {
      setMainSplit("balanced");
    }
  };

  useEffect(() => {
    const next = getGroupForTab(centerTab);
    if (next && next !== activeGroup) {
      setActiveGroup(next);
    }
  }, [centerTab, activeGroup]);

  useEffect(() => { setWorkspaceToolsOpen(false); }, [centerTab]);

  // Get filtered tabs for the active group
  const visibleTabs = useMemo(
    () => {
      const groupTabs = getTabsForGroup(activeGroup);
      return CENTER_TAB_ITEMS.filter((tab) => groupTabs.includes(tab.id));
    },
    [activeGroup]
  );

  return (
    <>
      <Sidebar
        isOpen={sidebarOpen}
        onToggle={handleSidebarToggle}
        activeTab={centerTab}
        onTabSelect={handleSidebarTabSelect}
        onGroupSelect={setActiveGroup}
        activeGroup={activeGroup}
        chatActive={mainSplit === "chat"}
        onChatSelect={() => { setMainSplit("chat"); if (window.innerWidth <= 900) setSidebarOpen(false); }}
      />
      <div className={appClass}>
      <WorkspaceHeader projectName={selectedProject?.name} branch={gitHeadBranch} online={daemonStatus.ok} connectionLabel={daemonChecking ? "connexion…" : daemonStatus.label}
        split={mainSplit} onSplit={setMainSplit} onProject={() => setModalLoadOpen(true)} onTools={() => setWorkspaceToolsOpen(true)} />
      <WorkspaceTools open={workspaceToolsOpen} onClose={() => setWorkspaceToolsOpen(false)}>
        <div className="app-header-row">

          {selectedProject ? (
            <div className="app-header-meta" aria-label="Projet et branches Git">
              <span className="app-header-project">
                <span className="app-header-project-name">{selectedProject.name}</span>
                <code className="app-header-project-id" title={selectedProject.id}>
                  {selectedProject.id.slice(0, 8)}…
                </code>
              </span>
              <span className="app-header-code-rag" aria-label="Index code du projet">
                {codeRagStatusLoading ? (
                  <span className="code-rag-badge code-rag-badge--loading" data-testid="studio-code-rag-badge">
                    Index…
                  </span>
                ) : codeRagStatusError ? (
                  <span
                    className="code-rag-badge code-rag-badge--error"
                    data-testid="studio-code-rag-badge"
                    title={codeRagBadgeTitle}
                  >
                    Index indisponible
                  </span>
                ) : codeRagStatus ? (
                  <span
                    className={`code-rag-badge code-rag-badge--${codeRagBadgeVariant}`}
                    data-testid="studio-code-rag-badge"
                    title={codeRagBadgeTitle}
                  >
                    {codeRagBadgeVariant === "absent"
                      ? "Non indexé"
                      : codeRagBadgeVariant === "stale"
                        ? "Index obsolète"
                        : "Indexé"}
                  </span>
                ) : null}
                <Button
                  variant="secondary"
                  size="sm"
                  className="app-header-reindex-btn"
                  data-testid="studio-code-rag-reindex"
                  disabled={codeRagReindexBusy || codeRagStatusLoading}
                  title="Reconstruire l’index local des sources (recherche et contexte pour l’agent)"
                  onClick={() => void onReindexCodeRag()}
                >
                  {codeRagReindexBusy ? "Réindexation…" : "Réindexer"}
                </Button>
              </span>
              <span className="app-header-branches">
                <span className="app-header-branch" title="Branche Git courante (HEAD)">
                  <span className="app-header-branch-label">HEAD</span>
                  <code>{gitHeadBranch ?? "—"}</code>
                  {gitWorktreeClean === false ? (
                    <span className="app-header-dirty" title="Modifications non commitées">
                      ●
                    </span>
                  ) : null}
                  {gitWorktreeClean === true ? (
                    <span className="app-header-clean hint" title="Arbre de travail propre">
                      propre
                    </span>
                  ) : null}
                </span>
                {activeBranch ? (
                  <span className="app-header-branch" title="Branche d’évolution Code Studio sélectionnée">
                    <span className="app-header-branch-label">Évolution</span>
                    <code>{activeBranch}</code>
                  </span>
                ) : null}
                <span className="header-menu-wrap app-header-git-popover">
                  <Button
                    variant="ghost"
                    size="sm"
                    data-testid="studio-git-worktree-toggle"
                    disabled={!selectedId}
                    aria-expanded={gitStatusPopoverOpen}
                    title="Fichiers modifiés (git status --porcelain)"
                    onClick={() => setGitStatusPopoverOpen((v) => !v)}
                  >
                    Git Δ{gitWorktreeLines.length ? ` (${gitWorktreeLines.length})` : ""}
                  </Button>
                  {gitStatusPopoverOpen ? (
                    <>
                      <div
                        className="header-menu-backdrop"
                        role="presentation"
                        aria-hidden
                        onClick={() => setGitStatusPopoverOpen(false)}
                      />
                      <div
                        className="header-menu-panel git-worktree-popover"
                        role="dialog"
                        aria-label="État du worktree Git"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <p className="hint">
                          Lignes renvoyées par le daemon (max. 200) — même source que l’indicateur « propre » / ●.
                        </p>
                        {gitWorktreeLines.length === 0 ? (
                          <p className="hint">Aucune modification détectée (arbre propre).</p>
                        ) : (
                          <div className="git-worktree-table-wrap">
                            <table className="git-worktree-table">
                              <thead>
                                <tr>
                                  <th>Statut</th>
                                  <th>Chemin</th>
                                </tr>
                              </thead>
                              <tbody>
                                {gitWorktreeLines.map((row, idx) => (
                                  <tr key={`${row.path}-${idx}`}>
                                    <td>
                                      <code>{row.status}</code>
                                    </td>
                                    <td>
                                      <code>{row.path}</code>
                                    </td>
                                  </tr>
                                ))}
                              </tbody>
                            </table>
                          </div>
                        )}
                      </div>
                    </>
                  ) : null}
                </span>
              </span>
            </div>
          ) : (
            <span className="hint app-header-placeholder">Aucun projet chargé</span>
          )}
        </div>
      <nav className="app-header-nav" aria-label="Menus Code Studio">
        {openHeaderMenu ? (
          <div
            className="header-menu-backdrop"
            role="presentation"
            aria-hidden
            onClick={() => setOpenHeaderMenu(null)}
          />
        ) : null}

        <div className="header-menu-wrap">
          <Button
            variant="ghost"
            size="sm"
            className="header-menu-trigger"
            data-testid="studio-project-settings-menu"
            aria-expanded={openHeaderMenu === "project"}
            onClick={() => setOpenHeaderMenu((m) => (m === "project" ? null : "project"))}
          >
            Projet
          </Button>
          {openHeaderMenu === "project" ? (
            <div className="header-menu-panel" onClick={(e) => e.stopPropagation()}>
              <div className="project-actions-row">
                <Button
                  variant="default"
                  size="sm"
                  onClick={() => {
                    setOpenHeaderMenu(null);
                    setModalCreateOpen(true);
                  }}
                >
                  Créer un projet
                </Button>
                <Button
                  variant="secondary"
                  size="sm"
                  data-testid="studio-load-project"
                  onClick={() => {
                    setOpenHeaderMenu(null);
                    void (async () => {
                      await refreshProjects();
                      setModalLoadOpen(true);
                    })();
                  }}
                >
                  Charger un projet
                </Button>
              </div>
              {selectedProject ? (
                <p className="hint sidebar-project-hint">
                  Projet actif : {selectedProject.name}.
                </p>
              ) : (
                <p className="hint">Aucun projet chargé — utilisez les actions ci-dessus.</p>
              )}
              {selectedId ? (
                <div className="project-settings">
                  <div className="studio-danger-zone">
                    <h3 className="header-menu-section-title">Zone de danger</h3>
                    <p className="hint">
                      Supprime définitivement le dossier du projet sur ce poste (fichiers et dépôt Git locaux, index code du
                      daemon).
                    </p>
                    <Button
                      variant="danger"
                      size="sm"
                      data-testid="studio-delete-project-settings"
                      onClick={() => selectedProject && openDeleteProjectDialog(selectedProject)}
                    >
                      Supprimer ce projet…
                    </Button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        <div className="header-menu-wrap">
          <Button
            variant="ghost"
            size="sm"
            className="header-menu-trigger"
            aria-expanded={openHeaderMenu === "evolutions"}
            title="Créer/sélectionner une branche d’évolution Git"
            onClick={() => setOpenHeaderMenu((m) => (m === "evolutions" ? null : "evolutions"))}
          >
            Évolutions Git
          </Button>
          {openHeaderMenu === "evolutions" ? (
            <div className="header-menu-panel" onClick={(e) => e.stopPropagation()}>
              <p className="hint">
                Branche de travail isolée pour une évolution (idée ou feature) ; gérez comparaison, merge et abandon depuis
                l’onglet « Branches ».
              </p>
              <label className="field">
                <span>Label de branche (optionnel)</span>
                <Input
                  value={evoLabel}
                  onChange={(e) => setEvoLabel(e.target.value)}
                  placeholder="ex. auth-login"
                />
              </label>
              <Button
                variant="secondary"
                className="w-full"
                disabled={!selectedId}
                title={!selectedId ? "Chargez un projet pour créer une branche d’évolution." : undefined}
                onClick={() => void onNewEvolution()}
              >
                Créer une branche studio/…
              </Button>
              <ul className="evo-list">
                {evolutions.map((e) => (
                  <li key={e.id}>
                    <Button
                      variant="ghost"
                      size="sm"
                      className={e.id === selectedEvoId ? "active" : undefined}
                      onClick={() => setSelectedEvoId(e.id)}
                    >
                      <span className="evo-branch">{e.branch}</span>
                      <span className="evo-status">{e.status}</span>
                    </Button>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>

        <div className="header-menu-wrap header-menu-wrap--right">
          <Button
            variant="ghost"
            size="sm"
            className="header-menu-trigger"
            aria-expanded={openHeaderMenu === "ops"}
            title="Importer un dépôt et lancer un build"
            onClick={() => setOpenHeaderMenu((m) => (m === "ops" ? null : "ops"))}
          >
            Import &amp; build
          </Button>
          {openHeaderMenu === "ops" ? (
            <div className="header-menu-panel" onClick={(e) => e.stopPropagation()}>
              <div className="ops-panel">
                <div className="ops-group ops-group--stacked">
                  <label className="field">
                    <span>URL du dépôt (HTTPS)</span>
                    <Input
                      className="ops-input"
                      value={cloneUrl}
                      onChange={(e) => setCloneUrl(e.target.value)}
                      placeholder="https://github.com/…"
                      title="Adresse Git distante à cloner dans le dossier du projet Code Studio pour récupérer le code d’un dépôt distant."
                    />
                  </label>
                  <Button
                    variant="secondary"
                    className="w-full"
                    disabled={!selectedId}
                    title="Exécute git clone dans le répertoire du projet Code Studio pour récupérer le code d’un dépôt distant."
                    onClick={() => void onClone()}
                  >
                    Cloner (HTTPS)
                  </Button>
                </div>
                <div className="ops-group ops-group--stacked">
                  <label className="field">
                    <span>Commande de build</span>
                    <Input
                      className="ops-input"
                      value={buildCmd}
                      onChange={(e) => setBuildCmd(e.target.value)}
                      placeholder="npm run build"
                      title="Ligne de commande exécutée dans le dossier projet (ex. npm run build, cargo build)."
                    />
                  </label>
                  <Button
                    variant="default"
                    className="w-full"
                    disabled={!selectedId || buildState === "running"}
                    title="Lance la commande sur le serveur Akasha et affiche la sortie dans le journal de build (panneau droit)."
                    onClick={() => void onBuild()}
                  >
                    {buildState === "running" ? "Build en cours…" : "Exécuter le build"}
                  </Button>
                </div>
                {status ? <div className="banner banner-ok">{status}</div> : null}
              </div>
            </div>
          ) : null}
        </div>

        <div className="header-menu-wrap header-menu-wrap--right">
          <Button
            variant="ghost"
            size="sm"
            className="header-menu-trigger"
            aria-expanded={openHeaderMenu === "agent"}
            title="Actions agent (régénération plan/design, capacités)"
            onClick={() => setOpenHeaderMenu((m) => (m === "agent" ? null : "agent"))}
          >
            Agent / actions
          </Button>
          {openHeaderMenu === "agent" ? (
            <div className="header-menu-panel" onClick={(e) => e.stopPropagation()}>
              {agentHint ? <p className="hint agent-hint">{agentHint}</p> : null}
              {!activeBranch ? (
                <p className="hint agent-branch-hint">
                  Aucune branche d’évolution sélectionnée : les messages utilisent la branche <strong>HEAD</strong> affichée
                  dans l’en-tête. Créez une branche dans « Évolutions Git » pour isoler une évolution.
                </p>
              ) : null}
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                disabled={!selectedId}
                title="Envoie une consigne à l’agent pour créer ou remplir CODE_STUDIO_PLAN.md"
                onClick={() => void onRegeneratePlan()}
              >
                Initialiser / régénérer le plan (CODE_STUDIO_PLAN.md)
              </Button>
              <Button
                variant="secondary"
                size="sm"
                className="w-full"
                disabled={!selectedId}
                title="Envoie une consigne à l’agent pour créer ou compléter DESIGN.md"
                onClick={() => void onRegenerateDesign()}
              >
                Initialiser / régénérer le design (DESIGN.md)
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="w-full"
                disabled={!selectedId}
                title="Force une recréation de DESIGN.md à partir des styles réellement présents dans le dépôt."
                onClick={() => void onRegenerateDesign(true)}
              >
                Recréer DESIGN.md depuis le style du projet
              </Button>
              <Button variant="ghost" size="sm" className="w-full" onClick={() => setShowAgentMatrix((v) => !v)}>
                {showAgentMatrix ? "Masquer" : "Afficher"} la matrice des capacités agents
              </Button>
              {showAgentMatrix ? <AgentCapabilitiesTable projectId={selectedId} codeMode={codeMode} /> : null}
            </div>
          ) : null}
        </div>

      </nav>
      </WorkspaceTools>

      <div className="app-feedback">
        {daemonChecking ? <AsyncState kind="loading" title="Connexion au daemon…" /> : !daemonStatus.ok ? (
          <AsyncState kind="offline" title="Daemon hors ligne" description="Les brouillons restent disponibles. Démarrez le daemon Akasha puis réessayez." detail={daemonStatus.detail}
            action={{ label: "Reconnexion", onClick: () => { setDaemonChecking(true); setDaemonRetry(n => n + 1); void refreshProjects(); } }}
            secondaryAction={{ label: "Ouvrir le cockpit", onClick: () => setCenterTab("cockpit") }} />
        ) : null}
        {projectsError && daemonStatus.ok ? <AsyncState kind="error" title="Projets indisponibles" detail={projectsError} action={{ label: "Réessayer", onClick: () => void refreshProjects(), disabled: projectsLoading }} /> : null}
        {error ? <AsyncState kind="error" title="Envoi ou action interrompue" description={`${redactSecrets(error).replace(/^Error: /, "").slice(0, 260)} Vos saisies sont conservées.`} detail={error}
          action={{ label: "Voir les logs", onClick: () => setCenterTab("logs") }} secondaryAction={{ label: "Fermer le message", onClick: () => setError(null) }} /> : null}
      </div>
      <div className={appMainClass}>
      <div className="center">
        <div className="center-tabs" role="tablist" aria-label="Navigation principale Code Studio">
          {visibleTabs.map((tab) => (
            <Button
              key={tab.id}
              variant="ghost"
              size="sm"
              role="tab"
              aria-selected={centerTab === tab.id}
              className={`center-tab ${centerTab === tab.id ? "active" : ""}`}
              onClick={() => setCenterTab(tab.id)}
              data-testid={tab.testId}
              title={`Ouvrir l’onglet ${tab.label}`}
            >
              {tab.label}
            </Button>
          ))}
        </div>
        {centerTab === "dashboard" ? (
          <div className="center-body">
            <DeliveryCycle
              hasProject={Boolean(selectedId)}
              taskRunning={Boolean(dashboardActiveTask)}
              taskFinished={Boolean(taskTrace?.done)}
              dirty={gitWorktreeClean === false}
              hasEvolution={Boolean(selectedEvoId)}
              verifyRan={buildState === "success"}
              onStep={(_step: DeliveryStepId, target) => {
                if (target === "chat") setMainSplit("chat");
                if (target === "preview") setCenterTab("preview");
                if (target === "branches") setCenterTab("branches");
              }}
            />
            <ProjectDashboard
              project={dashboardProjectMeta}
              loading={projectsLoading && !selectedId}
              onCreateProject={() => setModalCreateOpen(true)}
              onLoadProject={() => setModalLoadOpen(true)}
              codeRagError={codeRagStatusError}
              codeRagBusy={codeRagStatusLoading || codeRagReindexBusy}
              onReindex={() => void onReindexCodeRag()}
              codeRagStatus={codeRagStatus ?? undefined}
              activeTask={dashboardActiveTask}
              lastSyncedAt={dashboardLastSyncAt}
              onStartAgent={() => {
                setMainSplit("chat");
              }}
              onOpenKanban={() => setCenterTab("kanban")}
              onOpenPlan={() => setCenterTab("plan")}
              onOpenDesign={() => setCenterTab("design")}
              onOpenPreview={() => setCenterTab("preview")}
              onOpenBranches={() => setCenterTab("branches")}
            />
            {selectedId ? (
              <section className="panel panel-collapsible">
                <Button
                  variant="ghost"
                  size="sm"
                  className="panel-collapse-trigger"
                  aria-expanded={dashboardProjectSettingsOpen}
                  onClick={() => setDashboardProjectSettingsOpen((v) => !v)}
                >
                  <span className="panel-collapse-chevron">{dashboardProjectSettingsOpen ? "▾" : "▸"}</span>
                  <h2>Paramètres du projet</h2>
                </Button>
                {dashboardProjectSettingsOpen ? (
                  <div className="panel-collapse-inner" style={{ maxHeight: "55vh", overflowY: "auto" }}>
                    <div className="project-settings">
                  <div className="rename-box">
                    <label className="field">
                      <span>Renommer l’affichage</span>
                      <Input value={renameDraft} onChange={(e) => setRenameDraft(e.target.value)} />
                    </label>
                    <Button variant="secondary" size="sm" onClick={() => void onRenameProject()}>
                      Enregistrer le nom
                    </Button>
                  </div>
                  <div className="stack-box">
                    <div className="field stack-box-intro">
                      <span>Stack technique (agents Code Studio)</span>
                      <p className="hint stack-hint">
                        S’ajoute au message côté daemon : les agents doivent respecter cette stack sauf consigne explicite
                        contraire dans le chat. Un projet déjà configuré s’ouvre en « Personnalisé » avec le texte enregistré.
                      </p>
                    </div>
                    <StackWizard
                      presetId={stackPresetId}
                      onPresetChange={onStackPresetSelect}
                      customText={stackCustomText}
                      onCustomTextChange={setStackCustomText}
                      addons={stackAddons}
                      onToggleAddon={toggleStackAddon}
                      composedStack={composedStack}
                    />
                    <Button variant="secondary" size="sm" onClick={() => void onSaveTechStack()}>
                      Enregistrer la stack
                    </Button>
                  </div>
                  <div className="evolution-policy-box">
                    <p className="hint evolution-policy-intro">
                      Résumé produit (périmètre initial), résumé d’évolution et notes de politique : injectés dans les prochains
                      messages (daemon). Le résumé produit sert surtout au plan et au périmètre ; le résumé d’évolution à la
                      session ou à la branche courante.
                    </p>
                    <label className="field">
                      <span>Résumé produit (objectif de l’application)</span>
                      <Textarea
                        className="evolution-policy-textarea"
                        rows={4}
                        spellCheck={false}
                        value={projectSummaryDraft}
                        onChange={(e) => setProjectSummaryDraft(e.target.value)}
                        placeholder="Ex. application à réaliser, utilisateurs cibles, fonctionnalités clés, contraintes…"
                      />
                    </label>
                    <label className="field">
                      <span>Résumé d’évolution / session</span>
                      <Textarea
                        className="evolution-policy-textarea"
                        rows={4}
                        spellCheck={false}
                        value={evolutionSummaryDraft}
                        onChange={(e) => setEvolutionSummaryDraft(e.target.value)}
                        placeholder="Ex. objectif de la branche, décisions déjà prises, ce qu’il reste à faire…"
                      />
                    </label>
                    <label className="field">
                      <span>Notes de politique (outils, périmètre)</span>
                      <Textarea
                        className="evolution-policy-textarea"
                        rows={4}
                        spellCheck={false}
                        value={policyNotesDraft}
                        onChange={(e) => setPolicyNotesDraft(e.target.value)}
                        placeholder="Ex. ne pas exécuter de commandes hors scripts/ ; pas de dépendances réseau sans accord…"
                      />
                    </label>
                    <label className="field">
                      <span>Enforcement tickets</span>
                      <Select
                        value={ticketEnforcementModeDraft}
                        onChange={(e) => setTicketEnforcementModeDraft(e.target.value as "off" | "soft" | "strict")}
                      >
                        <option value="off">off (suivi automatique, sans blocage)</option>
                        <option value="soft">soft (avertit si aucun ticket n’est lié)</option>
                        <option value="strict">strict (ticket obligatoire)</option>
                      </Select>
                    </label>
                    <Button variant="secondary" size="sm" onClick={() => void onSaveEvolutionAndPolicy()}>
                      Enregistrer résumés &amp; politique
                    </Button>
                  </div>
                  <div className="evolution-policy-box">
                    <p className="hint evolution-policy-intro">
                      Critères de fin (Definition of Done) : texte libre ou JSON <code>criteria</code> avec{" "}
                      <code>manual</code>, <code>file_exists</code>, <code>command_ok</code> — envoyés avec chaque message
                      agent tant que le champ n’est pas vide (voir spec Code Studio).
                    </p>
                    <label className="field" htmlFor="acceptance-criteria-draft-dashboard">
                      <span>Critères d&apos;acceptation (optionnel)</span>
                      <Textarea
                        id="acceptance-criteria-draft-dashboard"
                        className="evolution-policy-textarea"
                        rows={5}
                        spellCheck={false}
                        aria-label="Critères d'acceptation Code Studio"
                        data-testid="acceptance-criteria-draft"
                        value={acceptanceCriteriaDraft}
                        onChange={(e) => setAcceptanceCriteriaDraft(e.target.value)}
                        placeholder={
                          'Ex. liste en texte libre, ou JSON : {"criteria":[{"id":"1","text":"…","kind":"manual"},{"id":"2","text":"…","kind":"file_exists","path":"src/x.ts"}]}'
                        }
                      />
                    </label>
                    <label className="field" htmlFor="active-ticket-id-dashboard">
                      <span>Ticket actif (optionnel)</span>
                      <Input
                        id="active-ticket-id-dashboard"
                        value={activeTicketId ?? ""}
                        onChange={(e) => setActiveTicketId(e.target.value.trim() || null)}
                        placeholder="UUID ticket (injecté dans les prochains messages)"
                      />
                    </label>
                    </div>
                  </div>
                  </div>
                ) : null}
              </section>
            ) : null}
          </div>
        ) : centerTab === "kanban" ? (
          <div className="center-body">
            <KanbanBoard
              projectId={selectedId}
              defaultAgent={agent || undefined}
              ticketEnforcementMode={ticketEnforcementModeDraft}
              onLaunchTicket={onLaunchTicket}
              onOpenTaskTracking={onOpenTaskDetailModal}
            />
          </div>
        ) : centerTab === "editor" ? (
          <div className="center-body editor-pane">
            <div className="editor-layout">
              <details className="editor-file-pane" open={editorTreeOpen} onToggle={event => setEditorTreeOpen(event.currentTarget.open)}>
                <summary className="editor-tree-toggle">Fichiers du projet</summary>
                <div className="editor-file-pane-header">
                  <input
                    className="editor-quick-open"
                    value={editorQuickQuery}
                    disabled={!selectedId}
                    placeholder="Ouvrir un fichier…"
                    aria-label="Ouverture rapide"
                    onChange={(event) => setEditorQuickQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key !== "Enter") return;
                      const match = filterPaths(files, editorQuickQuery)[0];
                      if (match) void openFile(match);
                    }}
                  />
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={!selectedId}
                    title="Recharger la liste depuis le daemon"
                    onClick={() => void refreshFiles()}
                  >
                    Rafraîchir
                  </Button>
                </div>
                {editorQuickQuery.trim() && selectedId ? (
                  <ul className="editor-quick-open-list">
                    {filterPaths(files, editorQuickQuery).map((path) => (
                      <li key={path}>
                        <Button type="button" variant="ghost" size="sm" onClick={() => void openFile(path)}>
                          {path}
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                {!selectedId ? (
                  <p className="hint editor-file-pane-hint">Sélectionnez un projet pour voir ses fichiers.</p>
                ) : files.length === 0 ? (
                  <p className="hint editor-file-pane-hint">
                    Aucun fichier encore — envoyez une consigne à l’agent ou clonez un dépôt. Après une tâche terminée,
                    utilisez « Rafraîchir » si la liste ne se met pas à jour.
                  </p>
                ) : (
                  <div className="file-list-scroll">
                    <>
                    {filesLoading ? <AsyncState kind="loading" title="Chargement des fichiers…" /> : filesError ? <AsyncState kind="error" title="Fichiers indisponibles" detail={filesError} action={{ label: "Réessayer", onClick: () => void loadFiles() }} /> : files.length === 0 ? <AsyncState kind="empty" title="Ce projet ne contient aucun fichier" description="Décrivez à l’agent ce que vous souhaitez créer." action={{ label: "Demander à l’agent", onClick: () => setMainSplit("chat") }} /> : null}
                    <EditorFileTree
                      files={files}
                      activePath={filePath}
                      onOpenFile={(p) => void openFile(p)}
                      onDeleteFile={(p) => void onDeleteFile(p)}
                      onRenamePath={(from, to) => handleStudioRename(from, to)}
                    />
                    </>
                  </div>
                )}
              </details>
              <div className="editor-editor-pane">
                {editorLoading ? <AsyncState kind="loading" title="Ouverture du fichier…" /> : null}
                {editorError ? <AsyncState kind="error" title="Fichier indisponible" detail={editorError} action={{ label: "Actualiser les fichiers", onClick: () => void loadFiles() }} /> : null}
                <div className="editor-tabs" role="tablist" aria-label="Fichiers ouverts">
                  {editorBuffers.map((buffer) => (
                    <div key={buffer.path} className={`editor-tab ${buffer.path === filePath ? "is-active" : ""}`}>
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        role="tab"
                        aria-selected={buffer.path === filePath}
                        onClick={() => activateBuffer(buffer)}
                      >
                        {buffer.path.split("/").pop()}
                        {bufferDirty(buffer) ? " •" : ""}
                      </Button>
                      <Button type="button" variant="ghost" size="sm" aria-label={`Fermer ${buffer.path}`} onClick={() => closeEditorTab(buffer.path)}>
                        ×
                      </Button>
                    </div>
                  ))}
                </div>
                <div className="editor-toolbar">
                  <span className="pane-title-inline">Éditeur</span>
                  {filePath ? (
                    <code className="editor-open-path" title={filePath}>
                      {filePath}
                    </code>
                  ) : null}
                  <Button
                    variant="default"
                    size="sm"
                    data-testid="studio-save-file"
                    disabled={!selectedId || !filePath || editorBinary || !editorDirty}
                    title="Enregistrer sur le disque du projet (Ctrl+S ou Cmd+S)"
                    onClick={() => void saveEditor()}
                  >
                    Enregistrer
                  </Button>
                  {isMarkdownPath(filePath) ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      onClick={() => setEditorMarkdownPreview((v) => !v)}
                    >
                      {editorMarkdownPreview ? "Éditer Markdown" : "Preview Markdown"}
                    </Button>
                  ) : null}
                </div>
                {!filePath ? <AsyncState kind="empty" title="Aucun fichier ouvert" description="Choisissez un fichier dans l’arborescence ou utilisez l’ouverture rapide." /> : editorMarkdownPreview && isMarkdownPath(filePath) ? (
                  <div className="markdown-doc-preview">
                    <MarkdownBlock text={editorText} className="md-content" />
                  </div>
                ) : (
                  <CodeEditor
                    key={selectedId}
                    projectId={selectedId}
                    hasDirtyBuffers={editorBuffers.some(bufferDirty)}
                    onOpenLocation={async (path) => { await openFile(path); }}
                    onFilesApplied={reloadChangedEditorFiles}
                    path={filePath}
                    value={editorText}
                    onChange={onEditorChange}
                    onValidate={(markers) => {
                      const next = markers.slice(0, 8).map((marker) => ({ line: marker.startLineNumber, message: marker.message }));
                      setEditorDiagnostics((prev) => {
                        const same =
                          prev.length === next.length &&
                          prev.every((row, index) => row.line === next[index]?.line && row.message === next[index]?.message);
                        return same ? prev : next;
                      });
                    }}
                  />
                )}
                <details className="editor-inspection">
                <summary>Recherche et diagnostics{editorDiagnostics.length ? ` · ${editorDiagnostics.length}` : ""}</summary>
                <div className="editor-search">
                  <input
                    className="editor-quick-open"
                    value={editorSearchQuery}
                    placeholder="Rechercher dans les fichiers du projet"
                    aria-label="Recherche dans le projet"
                    onChange={(event) => setEditorSearchQuery(event.target.value)}
                    onKeyDown={(event) => {
                      if (event.key === "Enter") void onSearchProject();
                    }}
                  />
                  <Button type="button" size="sm" variant="secondary" disabled={!selectedId || editorSearchBusy} onClick={() => void onSearchProject()}>
                    {editorSearchBusy ? "Recherche…" : "Rechercher"}
                  </Button>
                </div>
                {editorSearchBusy ? <AsyncState kind="loading" title="Recherche dans le projet…" /> : searchSummary ? <AsyncState kind={searchSummary.skipped ? "partial" : "empty"} title={editorSearchHits.length ? editorSearchHits.length + " résultat(s) affiché(s)" : "Aucun résultat pour « " + searchSummary.query + " »"} description={searchSummary.scanned + " fichiers examinés. " + (searchSummary.skipped ? searchSummary.skipped + " fichier(s) illisible(s). " : "") + "Affichage limité à 40 résultats."} /> : null}
                {editorSearchHits.length > 0 ? (
                  <ul className="editor-search-hits">
                    {editorSearchHits.map((hit) => (
                      <li key={`${hit.path}:${hit.line}`}>
                        <Button type="button" variant="ghost" size="sm" onClick={() => void openFile(hit.path)}>
                          {hit.path}:{hit.line} {hit.text}
                        </Button>
                      </li>
                    ))}
                  </ul>
                ) : null}
                <p className="hint editor-hint">
                  Diagnostics : {editorDiagnostics.length > 0
                    ? editorDiagnostics.map((marker) => `L${marker.line} ${marker.message}`).join(" · ")
                    : "aucun marqueur Monaco. Aucun serveur de langage n’est configuré ; seuls les diagnostics syntaxiques intégrés sont disponibles."}
                  {" "}Les chemins restent contrôlés par le daemon. Les fichiers binaires ne sont pas éditables.
                </p>
                </details>
              </div>
            </div>
          </div>
        ) : centerTab === "preview" ? (
          <StudioPreviewPane {...preview} projectId={selectedId} onChooseProject={() => setModalLoadOpen(true)} />
        ) : centerTab === "plan" ? (
          <div className="center-body plan-pane">
            <div className="preview-toolbar">
              <span className="pane-title-inline">CODE_STUDIO_PLAN.md</span>
              <Button
                variant="default"
                size="sm"
                disabled={!selectedId || planDocLoading}
                onClick={() => void onSavePlanFromTab()}
              >
                Enregistrer
              </Button>
              <Button
                variant="ghost"
                size="sm"
                disabled={!selectedId}
                title="Mémorise la version courante pour comparer (session navigateur)"
                onClick={() => {
                  if (!selectedId) return;
                  setPlanDocSnapshot(planDocText);
                  try {
                    sessionStorage.setItem(`akasha-plan-snap-${selectedId}`, planDocText);
                  } catch { /* quota / private mode — snapshot skipped */ }
                  setStatus("Référence plan mise à jour pour comparaison");
                }}
              >
                Référence (diff)
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!selectedId}
                onClick={() => void onCreateTicketsFromPlan()}
                title="Crée des tickets Kanban depuis les listes de tâches du plan"
              >
                Créer tickets Kanban
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={planDocLoading}
                onClick={() => setPlanMarkdownPreview((v) => !v)}
              >
                {planMarkdownPreview ? "Éditer Markdown" : "Preview Markdown"}
              </Button>
            </div>
            {planDocLoading ? (
              <p className="hint">Chargement…</p>
            ) : (
              <>
                <p className="hint plan-pane-hint">
                  Édition directe du fichier à la racine du projet. La « référence » sert d’instantané local pour voir si
                  le texte a changé depuis le dernier marquage.
                </p>
                <p className="plan-diff-stats">
                  {planDocSnapshot && planDocSnapshot !== planDocText
                    ? `Écart avec la référence : ${planDocText.length} vs ${planDocSnapshot.length} caractères.`
                    : "Aucun écart avec la référence mémorisée (ou référence identique)."}
                </p>
                {planMarkdownPreview ? (
                  <div className="markdown-doc-preview">
                    <MarkdownBlock text={planDocText} className="md-content" />
                  </div>
                ) : (
                  <Textarea
                    className="plan-doc-textarea"
                    spellCheck={false}
                    value={planDocText}
                    onChange={(e) => setPlanDocText(e.target.value)}
                    rows={28}
                    aria-label="Contenu de CODE_STUDIO_PLAN.md"
                  />
                )}
              </>
            )}
          </div>
        ) : centerTab === "design" ? (
          <div className="center-body plan-pane design-pane-root">
            <div className="preview-toolbar design-toolbar-wrap">
              <span className="pane-title-inline">DESIGN.md</span>
              <Button
                variant="default"
                size="sm"
                data-testid="studio-save-design"
                disabled={!selectedId || designDocLoading}
                onClick={() => void onSaveDesignFromTab()}
              >
                Enregistrer
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={!selectedId}
                onClick={() => onImportDesignFromDisk()}
              >
                Importer
              </Button>
              <Button variant="ghost" size="sm" disabled={!designDocText} onClick={() => onExportDesignDoc()}>
                Export DESIGN.md
              </Button>
              <Button variant="ghost" size="sm" disabled={!designDocText} onClick={() => onExportDesignTokens()}>
                Export tokens
              </Button>
              <Button variant="ghost" size="sm" disabled={!designDocText} onClick={() => onExportDesignCss()}>
                Export CSS
              </Button>
              <Button
                variant="secondary"
                size="sm"
                disabled={designDocLoading}
                onClick={() => setDesignMarkdownPreview((v) => !v)}
              >
                {designMarkdownPreview ? "Éditer Markdown" : "Preview Markdown"}
              </Button>
              <span className="design-view-toggle" role="group" aria-label="Affichage design">
                <Button
                  variant="ghost"
                  size="sm"
                  className={designViewMode === "split" ? "is-active" : undefined}
                  aria-pressed={designViewMode === "split"}
                  onClick={() => setDesignViewMode("split")}
                >
                  Les deux
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className={designViewMode === "visual" ? "is-active" : undefined}
                  aria-pressed={designViewMode === "visual"}
                  onClick={() => setDesignViewMode("visual")}
                >
                  Visuel
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  className={designViewMode === "source" ? "is-active" : undefined}
                  aria-pressed={designViewMode === "source"}
                  onClick={() => setDesignViewMode("source")}
                >
                  Source
                </Button>
              </span>
            </div>
            {designDocLoading ? (
              <p className="hint">Chargement…</p>
            ) : (
              <>
                <p className="hint plan-pane-hint">
                  Contrat design projet (source de vérité agent/UI). Statut: <strong>{parsedDesignDoc.status}</strong>.
                </p>
                {parsedDesignDoc.status === "absent" ? (
                  <p className="hint plan-pane-hint">
                    Aucun `DESIGN.md` détecté. Utilisez “Initialiser / régénérer le design” pour le recréer à partir des
                    styles présents dans le projet.
                  </p>
                ) : null}
                <p className="plan-diff-stats">
                  {designDocSnapshot && designDocSnapshot !== designDocText
                    ? `Écart avec la référence : ${designDocText.length} vs ${designDocSnapshot.length} caractères.`
                    : "Aucun écart avec la référence mémorisée (ou référence identique)."}
                </p>
                <div className="design-diagnostics-row">
                  {parsedDesignDoc.diagnostics.length > 0 ? (
                    <ul className="design-diagnostics" aria-label="Diagnostics DESIGN.md">
                      {parsedDesignDoc.diagnostics.map((d, idx) => (
                        <li key={`${d.path}-${idx}`} className={`design-diagnostic design-diagnostic--${d.severity}`}>
                          <strong>{d.severity.toUpperCase()}</strong> {d.path}: {d.message}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {designHasFixableDiagnostics ? (
                    <Button
                      variant="secondary"
                      size="sm"
                      className="design-fix-diagnostics-btn"
                      data-testid="studio-design-fix-diagnostics"
                      disabled={!selectedId}
                      title="Envoie une tâche à l’agent pour corriger uniquement DESIGN.md"
                      onClick={() => void onFixDesignDiagnostics()}
                    >
                      Demander à l’agent de corriger
                    </Button>
                  ) : null}
                </div>
                {designViewMode === "split" ? (
                  <div className="design-pane-split">
                    <div className="design-visual-scroll">
                      <DesignVisualBoard parsed={parsedDesignDoc} />
                    </div>
                    <div className="design-editor-scroll">
                      {designMarkdownPreview ? (
                        <div className="markdown-doc-preview">
                          <MarkdownBlock text={designDocText} className="md-content" />
                        </div>
                      ) : (
                        <Textarea
                          className="plan-doc-textarea"
                          spellCheck={false}
                          value={designDocText}
                          onChange={(e) => setDesignDocText(e.target.value)}
                          rows={28}
                          aria-label="Contenu de DESIGN.md"
                        />
                      )}
                    </div>
                  </div>
                ) : designViewMode === "visual" ? (
                  <div className="design-visual-only">
                    <div className="design-visual-scroll">
                      <DesignVisualBoard parsed={parsedDesignDoc} />
                    </div>
                  </div>
                ) : (
                  <div className="design-editor-scroll design-editor-only">
                    {designMarkdownPreview ? (
                      <div className="markdown-doc-preview">
                        <MarkdownBlock text={designDocText} className="md-content" />
                      </div>
                    ) : (
                      <Textarea
                        className="plan-doc-textarea"
                        spellCheck={false}
                        value={designDocText}
                        onChange={(e) => setDesignDocText(e.target.value)}
                        rows={28}
                        aria-label="Contenu de DESIGN.md"
                      />
                    )}
                  </div>
                )}
              </>
            )}
          </div>
        ) : centerTab === "branches" ? (
          <div className="center-body plan-pane branches-pane">
            <div className="preview-toolbar branches-toolbar">
              <span className="pane-title-inline">Gestion des branches</span>

              <Button
                variant="ghost"
                size="sm"
                onClick={() => {
                  void refreshGitBranches();
                  void refreshGitConflicts();
                }}
                title="Actualiser la liste des branches et l’état de conflit"
              >
                Rafraîchir
              </Button>
            </div>
            <p className="hint plan-pane-hint">
              Comparez les modifications avant de les intégrer à une autre branche. Les branches distantes sont affichées en lecture seule.
            </p>
            <p className="hint">Branche courante : {gitHeadBranch || "non déterminée"} · {gitWorktreeClean === null ? "État des fichiers à actualiser" : gitWorktreeClean ? "Aucune modification non enregistrée dans Git" : `${gitWorktreeLines.length} fichier(s) modifié(s), à examiner avant de changer de branche`}</p>
            {gitWorktreeLines.length ? <details><summary>Modifications locales</summary><ul>{gitWorktreeLines.map((line, index) => <li key={index}><code>{line.status} {line.path}</code></li>)}</ul></details> : null}
            <div className="branches-layout">
              <section className="panel branches-panel">
                <h2>
                  Vos branches
                </h2>
                {gitBranchesLoading ? <AsyncState kind="loading" title="Chargement des branches…" /> : null}
                {gitError ? <AsyncState kind="error" title="Données Git indisponibles" detail={gitError} action={{ label: "Actualiser Git", onClick: () => { void refreshGitBranches(); void refreshGitConflicts(); } }} /> : null}
                {!gitBranchesLoading && !gitError && !gitBranches.length ? <p className="hint">Aucune branche disponible. Choisissez un projet avec un dépôt Git initialisé.</p> : null}
                <ul className="branches-list">
                  {gitBranches.map((b) => (
                    <li key={b.name}>
                      <div className={`branches-item${b.current ? " is-current" : ""}`}>
                        <div className="branches-item-main">
                          <strong>{b.name}</strong>
                          {b.current ? <span className="branches-badge">active</span> : null}
                        </div>
                        <div className="branches-item-meta">
                          <span>{b.remote ? "Branche distante" : "Branche locale"}</span>
                          <span>{b.remote ? "Référence du dépôt distant" : b.upstream ? `Suivi : ${b.upstream} · ${b.ahead} commit(s) en avance, ${b.behind} en retard` : "Aucun suivi distant configuré"}</span>
                          <span>{b.last_commit_subject || "Aucun commit"}</span>
                          <span>Base de création : non enregistrée dans Git</span>
                        </div>
                        {!b.current && !b.remote ? (
                          <Button
                            variant="secondary"
                            size="sm"
                            onClick={() => void onCheckoutBranch(b.name)}
                            title="Passer sur cette branche"
                          >
                            Passer sur cette branche
                          </Button>
                        ) : null}
                      </div>
                    </li>
                  ))}
                </ul>
              </section>

              <section className="panel branches-panel">
                <h2>
                  Examiner avant de fusionner
                </h2>
                <div className="field-row">
                  <label className="field">
                    <span>Branche cible</span>
                    <Select value={gitCompareBase} onChange={(e) => { setGitCompareBase(e.target.value); setGitCompareResult(null); }}>
                      <option value="">Choisir…</option>
                      {gitBranches.filter(b => !b.remote).map((b) => (
                        <option key={`base-${b.name}`} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                  <label className="field">
                    <span>Branche source</span>
                    <Select value={gitCompareTarget} onChange={(e) => { setGitCompareTarget(e.target.value); setGitCompareResult(null); }}>
                      <option value="">Choisir…</option>
                      {gitBranches.map((b) => (
                        <option key={`target-${b.name}`} value={b.name}>
                          {b.name}
                        </option>
                      ))}
                    </Select>
                  </label>
                </div>
                <p className="hint">{gitBranches.length < 2 ? "Une seule branche locale : créez une évolution depuis les outils du projet pour comparer des changements." : !gitCompareTarget || gitCompareBase === gitCompareTarget ? "Choisissez deux branches différentes." : !gitCompareResult ? "Comparez les changements avant de décider de leur fusion." : "La source sera intégrée dans la cible sélectionnée. Git peut demander une résolution de conflits."}</p>
                <div className="project-actions-row">
                  <Button
                    variant="secondary"
                    size="sm"
                    disabled={!gitCompareBase || !gitCompareTarget || gitCompareBase === gitCompareTarget}
                    onClick={() => void onCompareBranches()}
                    title="Afficher les commits et statistiques de divergence"
                  >
                    Comparer
                  </Button>
                  <Button
                    variant="default"
                    size="sm"
                    disabled={!gitCompareResult || gitCompareBase === gitCompareTarget || gitMergeInProgress}
                    onClick={() => void onMergeBranches()}
                    title="Fusionner la branche source dans la cible"
                  >
                    Fusionner après examen
                  </Button>
                  {selectedEvoId ? <Button
                    variant="danger"
                    size="sm"
                    disabled={!selectedId || !selectedEvoId}
                    title="Abandonne la branche d’évolution sélectionnée sans fusion."
                    onClick={() => {
                      if (selectedId && selectedEvoId && window.confirm(`Abandonner l’évolution ${activeBranch ?? selectedEvoId} sans fusion ? Vérifiez ses modifications avant de continuer.`)) {
                        void api
                          .abandonEvolution(selectedId, selectedEvoId)
                          .then(() => refreshEvolutions())
                          .catch((e) => setError(String(e)));
                      }
                    }}
                  >
                    Abandonner la branche
                  </Button> : null}
                </div>
                {!selectedEvoId ? <p className="hint">Pour abandonner une évolution, sélectionnez-la dans les outils du projet.</p> : null}
                {gitCompareResult ? (
                  <div className="branches-compare-summary">
                    <p className="hint">
                      {gitCompareResult.target} → {gitCompareResult.base} | ahead {gitCompareResult.ahead} / behind{" "}
                      {gitCompareResult.behind}
                    </p>
                    <p className="hint">
                      {gitCompareResult.files_changed} fichiers, +{gitCompareResult.insertions} / -
                      {gitCompareResult.deletions}
                    </p>
                    <ul className="branches-commit-list">
                      {gitCompareResult.commits.slice(0, 12).map((c) => (
                        <li key={c.hash}>
                          <code>{c.hash.slice(0, 8)}</code> {c.subject}
                        </li>
                      ))}
                    </ul>
                  </div>
                ) : null}
              </section>

              <section className="panel branches-panel">
                <h2>
                  Résoudre les conflits
                </h2>
                {gitMergeInProgress ? (
                  <p className="hint branches-warning">
                    Merge en cours avec conflits potentiels. Résolvez les fichiers puis commit, ou annulez le merge.
                  </p>
                ) : (
                  <p className="hint">Aucun merge en conflit détecté.</p>
                )}
                {gitConflicts.length > 0 ? (
                  <ul className="branches-conflict-list">
                    {gitConflicts.map((f) => (
                      <li key={f}><code>{f}</code><p className="hint">Ouvrez ce fichier dans l’éditeur, résolvez les marqueurs de conflit puis enregistrez et créez un commit. Vous pouvez aussi annuler la fusion ci-dessous.</p></li>
                    ))}
                  </ul>
                ) : null}
                {gitMergeInProgress ? <Button
                  variant="danger"
                  size="sm"
                  disabled={!gitMergeInProgress}
                  onClick={() => void onAbortMerge()}
                  title="Annuler le merge en cours et revenir à l’état précédent"
                >
                  Annuler le merge
                </Button> : null}
              </section>
            </div>
          </div>
        ) : centerTab === "cockpit" ? (
          <div className="center-body preview-pane preview-pane--cockpit">
            <div className="preview-toolbar">
              <span className="pane-title-inline">Cockpit opérateur</span>
              <p className="hint preview-logs-hint">
                Vue opérateur: scheduler, task runs, process watch, terminal/PTy, outils, mémoire, MCP et lifecycle.
              </p>
            </div>
            <SwarmIsolationPanel
              worktrees={worktrees}
              busy={worktreeBusy}
              notice={worktreeNotice}
              onRefresh={() => void refreshWorktrees()}
              onIntegrate={(taskId) => {
                if (!selectedId) return;
                setWorktreeBusy(true);
                void api.integrateStudioWorktree(selectedId, taskId)
                  .then(() => {
                    setWorktreeNotice("Intégration demandée.");
                    return refreshWorktrees();
                  })
                  .catch((error: unknown) => setWorktreeNotice(String(error)))
                  .finally(() => setWorktreeBusy(false));
              }}
              onAbandon={(taskId) => {
                if (!selectedId) return;
                setWorktreeBusy(true);
                void api.abandonStudioWorktree(selectedId, taskId)
                  .then(() => {
                    setWorktreeNotice("Worktree abandonné.");
                    return refreshWorktrees();
                  })
                  .catch((error: unknown) => setWorktreeNotice(String(error)))
                  .finally(() => setWorktreeBusy(false));
              }}
            />
            <DaemonOpsPanel projectId={selectedId} />
          </div>
        ) : centerTab === "docs" ? (
          <div className="center-body plan-pane docs-pane">
            <div className="preview-toolbar">
              <span className="pane-title-inline">User documentation</span>
              <Button
                variant="ghost"
                size="sm"
                onClick={() => void window.open("/docs/USER_GUIDE.md", "_blank", "noopener,noreferrer")}
              >
                Open raw markdown
              </Button>
            </div>
            <p className="hint plan-pane-hint">
              End-user guide rendered directly inside Code Studio, with the application visual theme.
            </p>
            {userGuideLoading ? (
              <p className="hint">Loading documentation…</p>
            ) : userGuideError ? (
              <p className="hint">Consultez le centre de notifications pour le détail.</p>
            ) : (
              <div className="docs-pane-layout">
                <aside className="docs-pane-toc" aria-label="Documentation table of contents">
                  <h3>On this page</h3>
                  {userGuideToc.length > 0 ? (
                    <ul className="docs-pane-toc-list">
                      {userGuideToc.map((item) => (
                        <li key={`${item.id}-${item.level}`} data-level={item.level}>
                          <a href={`#${item.id}`}>{item.label}</a>
                        </li>
                      ))}
                    </ul>
                  ) : (
                    <p className="hint">No sections found.</p>
                  )}
                </aside>
                <div className="docs-pane-content markdown-doc-preview" data-testid="studio-doc-content">
                  <MarkdownBlock text={userGuideDoc} className="md-content" />
                </div>
              </div>
            )}
          </div>
        ) : centerTab === "agents" ? (
          <div className="center-body plan-pane docs-pane agents-page">
            <div className="preview-toolbar">
              <span className="pane-title-inline">Agents disponibles</span>
            </div>
            <div className="docs-pane-layout agents-page-layout">
              <aside className="docs-pane-toc agents-page-toc" aria-label="Sommaire agents">
                <h3>Dans cette page</h3>
                <ul className="docs-pane-toc-list">
                  <li><a href="#agents-overview" className={activeTocSection === "agents-overview" ? "is-active" : ""}>Vue d’ensemble</a></li>
                  <li><a href="#agents-role-selection" className={activeTocSection === "agents-role-selection" ? "is-active" : ""}>Choisir un rôle</a></li>
                  <li><a href="#agents-practices" className={activeTocSection === "agents-practices" ? "is-active" : ""}>Bonnes pratiques</a></li>
                  <li><a href="#agents-matrix" className={activeTocSection === "agents-matrix" ? "is-active" : ""}>Matrice des capacités</a></li>
                </ul>
              </aside>

              <div className="agents-page-content">
                <p className="hint plan-pane-hint agents-page-intro">
                  Cette vue récapitule les rôles des agents Code Studio et la façon dont le daemon les orchestre.
                  Pratique quand on veut éviter de parler dans le vide cosmique à un mauvais spécialiste.
                </p>
                <div className="agents-current-role" role="status" aria-live="polite">
                  <span className="agents-current-role-label">Rôle actuellement sélectionné</span>
                  <strong>{AGENT_OPTIONS.find((o) => o.value === agent)?.label ?? "Automatique"}</strong>
                  {agentHint ? <span className="hint agents-current-role-hint">{agentHint}</span> : null}
                </div>

                <div className="agents-grid">
                  <section className="panel agents-panel" id="agents-overview">
                    <h2 className="agents-section-title">
                      <Bot className="agents-section-icon" aria-hidden />
                      <span>Comment ça fonctionne</span>
                    </h2>
                    <p className="hint">
                      Par défaut, Code Studio route les demandes vers un chef de projet qui délègue ensuite au bon spécialiste.
                      Le sélecteur <strong>Rôle agent</strong> dans l’en-tête sert de préférence de routage pour les demandes envoyées.
                    </p>
                    <ul className="agents-bullet-list">
                      <li><strong>Automatique</strong> : laisse le daemon choisir la meilleure orchestration.</li>
                      <li><strong>Spécialiste</strong> : biaise la demande vers frontend, backend, full-stack, scaffold ou planner.</li>
                      <li><strong>Délégation simple</strong> : force une seule passe, sans chaîne de sous-agents.</li>
                    </ul>
                  </section>

                  <section className="panel agents-panel" id="agents-role-selection">
                    <h2 className="agents-section-title">
                      <Route className="agents-section-icon" aria-hidden />
                      <span>Quand choisir un rôle</span>
                    </h2>
                    <div className="agents-role-grid" role="list" aria-label="Sélection rapide du rôle agent">
                      {AGENT_OPTIONS.map((option) => {
                        const isActive = agent === option.value;
                        return (
                          <Button
                            key={option.value || "auto"}
                            variant="ghost"
                            size="sm"
                            className={`agents-role-card ${isActive ? "is-active" : ""}`}
                            aria-pressed={isActive}
                            title={`Sélectionner le rôle ${option.label}`}
                            onClick={() => setAgent(option.value)}
                            role="listitem"
                          >
                            <span className="agents-role-card-title">{option.label}</span>
                            <span className="agents-role-card-hint">{option.hint}</span>
                          </Button>
                        );
                      })}
                    </div>
                    <ul className="agents-bullet-list">
                      <li><strong>Scaffold</strong> pour initialiser une app ou créer une structure minimale.</li>
                      <li><strong>Frontend</strong> pour UI, styles, composants, accessibilité et navigation.</li>
                      <li><strong>Backend</strong> pour API, config, persistance et logique serveur.</li>
                      <li><strong>Full-stack</strong> pour une évolution qui traverse UI et backend.</li>
                      <li><strong>Planner</strong> pour l’analyse du dépôt et la mise à jour du plan en lecture seule.</li>
                    </ul>
                  </section>

                  <section className="panel agents-panel" id="agents-practices">
                    <h2 className="agents-section-title">
                      <ShieldCheck className="agents-section-icon" aria-hidden />
                      <span>Bonnes pratiques</span>
                    </h2>
                    <ul className="agents-bullet-list">
                      <li>Décrivez le résultat attendu, pas seulement l’outil à utiliser.</li>
                      <li>Renseignez la stack et les critères d’acceptation pour guider le routage.</li>
                      <li>Utilisez une branche d’évolution pour isoler une feature avant merge.</li>
                      <li>Gardez <code>Automatique</code> si vous n’avez pas besoin de contraindre le spécialiste.</li>
                    </ul>
                  </section>
                </div>

                <section className="panel agents-matrix-panel" id="agents-matrix">
                  <h2 className="agents-section-title">
                    <Sparkles className="agents-section-icon" aria-hidden />
                    <span>Matrice des capacités</span>
                  </h2>
                  <p className="hint">
                    Capacités calculées par le daemon pour le projet et le rôle effectifs.
                  </p>
                  <AgentCapabilitiesTable projectId={selectedId} codeMode={codeMode} />
                </section>
              </div>
            </div>
          </div>
        ) : centerTab === "settings" ? (
          <div className="center-body plan-pane">
            <div className="preview-toolbar">
              <span className="pane-title-inline">Paramètres de l’application</span>
            </div>
            <Accordion
              items={[
                {
                  id: "appearance",
                  title: "Apparence",
                  icon: "🎨",
                  content: (
                    <div className="settings-form-group">
                      <div className="field-row">
                        <label className="field">
                          <span>Thème</span>
                          <Select
                            value={uiTheme}
                            onChange={(e) => setUiTheme(e.target.value as ThemeId)}
                          >
                            {THEME_IDS.map((id) => (
                              <option key={id} value={id}>
                                {THEME_LABELS[id]}
                              </option>
                            ))}
                          </Select>
                        </label>
                        <label className="field">
                          <span>Densité</span>
                          <Select value={uiDensity} onChange={(e) => setUiDensity(e.target.value as typeof uiDensity)}>
                            <option value="normal">Normale</option>
                            <option value="compact">Compacte</option>
                          </Select>
                        </label>
                      </div>
                    </div>
                  ),
                  isOpen: true,
                },
                {
                  id: "conversation",
                  title: "Conversation",
                  icon: "💬",
                  content: (
                    <div className="settings-form-group">
                      <label className="field-inline delegate-single">
                        <Checkbox checked={chatOptionsOpen} onChange={(e) => setChatOptionsOpen(e.target.checked)} />
                        <span>Options conversation ouvertes par défaut</span>
                      </label>
                      <label className="field-inline delegate-single">
                        <Checkbox checked={chatSuggestionsOpen} onChange={(e) => setChatSuggestionsOpen(e.target.checked)} />
                        <span>Suggestions ouvertes par défaut</span>
                      </label>
                    </div>
                  ),
                  isOpen: false,
                },
                {
                  id: "build",
                  title: "Build & Logs",
                  icon: "🔨",
                  content: (
                    <div className="settings-form-group">
                      <label className="field-inline delegate-single">
                        <Checkbox checked={buildLogOpen} onChange={(e) => setBuildLogOpen(e.target.checked)} />
                        <span>Journal de build ouvert par défaut</span>
                      </label>
                    </div>
                  ),
                  isOpen: false,
                },
                {
                  id: "info",
                  title: "Informations",
                  icon: "ℹ️",
                  content: (
                    <div className="settings-form-group">
                      <p className="hint">
                        Les paramètres sont persistés localement (navigateur) pour ce poste.
                      </p>
                    </div>
                  ),
                  isOpen: false,
                },
              ] as AccordionItem[]}
              allowMultiple
              className="settings-accordion"
            />
          </div>
        ) : (
          <div className="center-body preview-pane preview-pane--logs">
            <div className="preview-toolbar">
              <span className="pane-title-inline">Logs du serveur de dev</span>
              <p className="hint preview-logs-hint">
                Sortie standard et erreurs du processus <code>npm run dev</code> (Vite, etc.). Ouvrez cet onglet pour voir les erreurs de compilation ou du backend qui n’apparaissent pas dans l’iframe.
              </p>
            </div>
            <DevServerLogView
              text={devServerLog}
              emptyHint="— (lancez la prévisualisation puis revenez ici — rafraîchissement automatique)"
            />
          </div>
        )}
      </div>

      <div className="chat-column">
        <aside className="chat-panel">
        {pendingInbox.length > 1 ? (
          <div className="pending-inbox-banner" role="status">
            {pendingInbox.length} tâche(s) en attente de réponse (file globale — ouvrez la bonne dans l’UI principale
            Akasha si besoin).
          </div>
        ) : null}

        <div className="chat-activity-area" ref={chatLogRef} role="region" aria-label="Messages et suivi de l’agent" tabIndex={0} onScroll={() => {
          const el = chatLogRef.current;
          if (!el) return;
          const nearBottom = el.scrollHeight - (el.scrollTop + el.clientHeight) < 56;
          chatPinnedByUserRef.current = !nearBottom;
          if (nearBottom) setChatHasUnseen(false);
        }}>
          {taskTrace ? <details className="chat-task-status" key={taskTrace.id}>
            <summary><span role="status" aria-atomic="true">{taskFeedbackTitle(taskTrace.status, taskTrace.outcome) ?? formatTaskStatusFr(taskTrace.status)}</span><span className="hint">Suivi et récupération</span></summary>
            {taskTrace.trackingNotice ? <p className="hint" role="status">{taskTrace.trackingNotice}</p> : null}
            <AsyncState kind={!taskTrace.done ? "loading" : taskFeedbackKind(taskTrace.status, taskTrace.outcome)}
            title={taskFeedbackTitle(taskTrace.status, taskTrace.outcome) ?? formatTaskStatusFr(taskTrace.status)} description={taskTrace.status === "failed" ? unconfirmedProjectBuildMessage(taskTrace.outcome) ?? taskTrace.line : taskTrace.line}
            action={{ label: "Détail de la tâche", onClick: () => void onOpenTaskDetailModal(taskTrace.id) }}
            secondaryAction={taskTrace.status === "failed" && isLocalContextWindowPreflightFailure(taskTraceFailureMessage)
              ? { label: "Choisir un modèle", onClick: () => applyUiSuggestedAction("focus_model_selector") }
              : taskTrace.status === "failed" && looksLikeContextWindowFailure(taskTraceFailureMessage)
                ? { label: compactRetryTaskId === taskTrace.id ? "Reprise…" : "Réessayer avec contexte allégé", disabled: compactRetryTaskId === taskTrace.id, onClick: () => applyUiSuggestedAction("retry_compacted_context", taskTrace.id) }
              : taskTrace.status === "failed" && looksLikeModelTransportFailure(taskTraceFailureMessage)
                ? { label: compactRetryTaskId === taskTrace.id ? "Reprise…" : "Reprendre la tâche", disabled: compactRetryTaskId === taskTrace.id, onClick: () => applyUiSuggestedAction("resume_task", taskTrace.id) }
              : taskTrace.status === "interrupted" ? { label: "Reprendre le suivi", onClick: () => resumeTaskTracking(taskTrace.id) } : taskTrace.status === "failed" ? { label: "Préparer une nouvelle demande", onClick: () => {
              const prompt = [...chat].reverse().find(message => message.role === "user" && message.task_id === taskTrace.id);
              if (prompt) setChatInput(prompt.text);
              document.querySelector<HTMLTextAreaElement>(".chat-form textarea")?.focus();
            } } : undefined} />
          {taskTrace?.done && ["failed", "interrupted", "cancelled"].includes(taskTrace.status) ? <div className="task-recovery-context"><p>{isLocalContextWindowPreflightFailure(taskTraceFailureMessage)
            ? "Code Studio a bloqué l’appel localement avant de contacter le fournisseur : la demande, les règles, les outils et le contexte récent ne tenaient pas dans la fenêtre configurée. Cette tentative a été arrêtée avant l’appel au modèle. Des opérations peuvent avoir réussi lors des tours précédents : consultez le détail de la tâche. Choisissez un modèle avec une fenêtre plus grande ou augmentez le contexte Ollama (`model_options.<modèle>.num_ctx` / `AKASHA_OLLAMA_NUM_CTX`) si la mémoire disponible le permet. Le détail de la tâche donne l’estimation utilisée."
            : looksLikeContextWindowFailure(taskTraceFailureMessage)
              ? "Le fournisseur du modèle a refusé la requête car le contexte dépasse sa fenêtre. Choisissez un modèle à fenêtre plus grande, augmentez le contexte configuré si les ressources le permettent, ou réduisez le contexte facultatif. Consultez le détail pour savoir si des outils ont déjà modifié des fichiers."
            : looksLikeModelTransportFailure(taskTraceFailureMessage)
              ? "La génération du modèle a échoué. Le détail indique le fournisseur, le modèle et les tentatives. Vérifiez la disponibilité du service et la mémoire, puis reprenez la tâche."
            : "La cause exacte dépend des événements enregistrés. Des fichiers ou commandes peuvent déjà avoir été modifiés : examinez le résultat avant une nouvelle demande."}</p><p className="hint">{isLocalContextWindowPreflightFailure(taskTraceFailureMessage)
              ? "La reprise de cette tâche ne change pas la fenêtre configurée. Changez le modèle ou le paramètre de contexte avant de relancer."
              : looksLikeContextWindowFailure(taskTraceFailureMessage)
                ? "Le fournisseur peut être retenté après un changement de modèle ou de contexte; l’historique durable reste conservé."
              : looksLikeModelTransportFailure(taskTraceFailureMessage)
                ? "La reprise conserve la tâche, le ticket et les opérations enregistrées. Aucun nouveau message de création n’est envoyé."
              : "La préparation recopie votre demande sans exécuter d’action. Une nouvelle soumission crée une autre tâche et peut répéter ses effets."}</p>{isLocalContextWindowPreflightFailure(taskTraceFailureMessage) ? <Button size="sm" variant="ghost" onClick={() => applyUiSuggestedAction("focus_model_selector")}>Choisir un modèle</Button> : null}<Button size="sm" variant="ghost" onClick={() => { setCenterTab("editor"); setMainSplit("balanced"); }}>Examiner les fichiers</Button><Button size="sm" variant="ghost" onClick={() => void navigator.clipboard.writeText(redactSecrets(`Tâche ${taskTrace.id}\n${taskTrace.status}\n${taskTrace.line}\n${JSON.stringify(taskTrace.outcome ?? {})}`)).catch(() => setError("Copie indisponible : consultez le détail de la tâche."))}>Copier le diagnostic</Button><TaskRecoveryPanel taskId={taskTrace.id} /></div> : null}
          </details> : null}
          <section className="chat-conversation-panel" aria-label="Conversation agent">
            <div className="conversation-heading"><span>Discussion</span><span className="conversation-project">{selectedProject?.name}</span></div>
            <ForkTreePanel
              messages={chat}
              events={forkEvents}
              activeTaskId={taskTrace?.id ?? chat[chat.length - 1]?.task_id ?? null}
              activeTaskStatus={taskTrace?.status}
              inspectedTaskId={inspectedForkTaskId}
              onInspect={setInspectedForkTaskId}
            />
            {chatHasUnseen ? (
              <Button
                variant="secondary"
                size="sm"
                className="chat-unseen-btn"
                onClick={() => {
                  const el = chatLogRef.current;
                  if (!el) return;
                  el.scrollTop = el.scrollHeight;
                  chatPinnedByUserRef.current = false;
                  setChatHasUnseen(false);
                }}
              >
                Nouveaux messages — aller en bas
              </Button>
            ) : null}
            <div className="chat-log">
              {chat.length === 0 ? <ChatWelcome hasProject={Boolean(selectedId)} onCreate={() => setModalCreateOpen(true)} onLoad={() => setModalLoadOpen(true)} onPrompt={text => { setChatInput(text); document.querySelector<HTMLTextAreaElement>(".chat-form textarea")?.focus(); }} /> : null}
              {chat.map((m, i) => (
                <div key={i} className={`bubble ${m.role}`}>
                  <div className="bubble-inner">
                    {m.role === "assistant" && m.task_id ? <TaskOutcomeSummary outcome={m.task_outcome} status={m.task_status} /> : null}
                    <MarkdownBlock text={m.role === "assistant" && m.task_status === "failed" ? unconfirmedProjectBuildMessage(m.task_outcome, m.text) ?? m.text : m.text} className="md-content md-content--bubble" />
                    {m.role === "user" && m.studio_ticket_id ? (
                      <Button
                        type="button"
                        variant="ghost"
                        size="sm"
                        className="bubble-ticket-link"
                        onClick={() => setCenterTab("kanban")}
                        title="Ouvrir le Kanban du projet"
                      >
                        Ticket Kanban · {m.studio_ticket_id.slice(0, 8)}
                      </Button>
                    ) : null}
                    {m.role === "user" && m.task_id ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="bubble-task-detail-btn"
                        aria-label="Fork à partir de ce message"
                        title="Fork à partir d’ici"
                        onClick={() => onOpenForkDialog(i, m)}
                      >
                        ⎇
                      </Button>
                    ) : null}
                    {m.role === "assistant" && m.task_id ? (
                      <Button
                        variant="ghost"
                        size="icon"
                        className="bubble-task-detail-btn"
                        aria-label="Détails de la tâche"
                        title="Voir statut, progression et événements daemon"
                        onClick={() => void onOpenTaskDetailModal(m.task_id!)}
                      >
                        ℹ
                      </Button>
                    ) : null}
                    {m.role === "assistant" && (m.studio_diff?.files.length || (m.task_id && m.task_status && api.isTaskTerminal(m.task_status))) ? (
                      <TaskReviewPanel
                        key={m.task_id ?? m.studio_diff?.task_id}
                        taskId={m.task_id ?? m.studio_diff!.task_id}
                        diff={m.studio_diff}
                        projectId={selectedId}
                        gitBranch={chat.find(message => message.role === "user" && message.task_id === m.task_id)?.git_branch ?? null}
                        acceptanceCriteria={chat.find(message => message.role === "user" && message.task_id === m.task_id)?.acceptance_criteria}
                        buildLog={buildLog}
                        onApplied={() => void refreshFiles()}
                        onOpenEditor={(path) => {
                          setCenterTab("editor");
                          setMainSplit("center");
                          if (path) void openFile(path);
                        }}
                        onOpenPreview={() => { setCenterTab("preview"); setMainSplit("center"); }}
                        onOpenBranches={() => { setCenterTab("branches"); setMainSplit("center"); }}
                      />
                    ) : null}
                  </div>
                </div>
              ))}
          {pendingHumanInput && taskTrace && pendingHumanInput.taskId === taskTrace.id ? (
            <div className="task-human-input">
              {humanInputRiskLevel ? (
                <span
                  className={`risk-badge risk-badge--${humanInputRiskLevel}`}
                  title="Estimation locale (mots-clés) — pas une analyse serveur"
                >
                  {riskLabel(humanInputRiskLevel)}
                </span>
              ) : null}
              <p className="task-human-input-question">{pendingHumanInput.question}</p>
              {pendingHumanInput.context ? <p className="task-human-input-context">{pendingHumanInput.context}</p> : null}
              {pendingHumanInput.choices?.length ? (
                <div className="task-human-input-choices">
                  {pendingHumanInput.choices.map((c) => (
                    <Button
                      key={c}
                      variant="secondary"
                      size="sm"
                      disabled={humanReplyBusy}
                      onClick={() => setHumanReplyDraft(c)}
                    >
                      {c}
                    </Button>
                  ))}
                </div>
              ) : null}
              {humanRefusalStreak >= 2 && looksLikeStructuredRefusal(humanReplyDraft) ? (
                <p className="denial-loop-hint" role="status">
                  Plusieurs refus d’affilée : précisez une <strong>question</strong> ou une <strong>alternative</strong>{" "}
                  pour éviter que l’agent réessaie la même action.
                </p>
              ) : null}
              <Textarea
                className="task-human-input-textarea"
                value={humanReplyDraft}
                onChange={(e) => setHumanReplyDraft(e.target.value)}
                placeholder="Réponse pour débloquer la tâche…"
                rows={3}
                disabled={humanReplyBusy}
              />
              <Button
                variant="default"
                size="sm"
                className="task-human-input-submit"
                disabled={humanReplyBusy || !humanReplyDraft.trim()}
                onClick={() => void onSubmitHumanReply()}
              >
                {humanReplyBusy ? "Envoi…" : "Envoyer la réponse à l’agent"}
              </Button>
            </div>
          ) : null}

            </div>
            {lastAssistant?.suggested_actions && lastAssistant.suggested_actions.length > 0 ? (
              <div className="chat-suggestions" aria-label="Prochaines étapes suggérées">
                <details open={chatSuggestionsOpen} onToggle={(e) => setChatSuggestionsOpen((e.currentTarget as HTMLDetailsElement).open)}>
                  <summary className="chat-suggestions-label">Suggestions ({lastAssistant.suggested_actions.length})</summary>
                  <div className="chat-suggestion-chips">
                    {lastAssistant.suggested_actions.map((a) => (
                      <Button
                        key={a.id}
                        variant="ghost"
                        size="sm"
                        className="chat-suggestion-chip"
                        disabled={a.ui_action === "retry_compacted_context" && compactRetryTaskId !== null}
                        onClick={() => {
                          if (a.kind === "message" && a.message) setChatInput(a.message);
                          if (a.kind === "ui") applyUiSuggestedAction(a.ui_action, lastAssistant.task_id);
                        }}
                      >
                        {a.ui_action === "retry_compacted_context" && compactRetryTaskId === lastAssistant.task_id ? "Reprise…" : a.label}
                      </Button>
                    ))}
                  </div>
                </details>
              </div>
            ) : null}
          </section>
        </div>

        {selectedId ? <div className="chat-panel-footer">
          <div className="composer-context" role="region" aria-label="Réglages du message" tabIndex={0}>
          {selectedId ? (
            <SendContextSummaryPanel
              projectId={selectedId}
              summary={summarizeSendContext({
                message: chatInput,
                files,
                includeFileRefs,
                includeCriteria: includeCriteriaOnSend,
                criteriaRaw: acceptanceCriteriaDraft,
                includeDesign: includeDesignOnSend && autoApplyDesign,
                includePolicy: includePolicyOnSend,
                policyHint: policyHintOneShot,
                agent,
                codeMode,
                modelLabel: lastObservedModel,
                requestedModelLabel: executionOptions.model ? `${JSON.parse(executionOptions.model).model} · ${JSON.parse(executionOptions.model).provider}` : "Automatique",
                providerLabel: "",
                permissionMode,
                ragStatus: codeRagStatus?.status ?? null,
                ragError: codeRagStatusError,
              })}
              includeFileRefs={includeFileRefs}
              includeCriteria={includeCriteriaOnSend}
              includeDesign={includeDesignOnSend}
              includePolicy={includePolicyOnSend}
              onIncludeFileRefs={setIncludeFileRefs}
              onIncludeCriteria={setIncludeCriteriaOnSend}
              onIncludeDesign={setIncludeDesignOnSend}
              onIncludePolicy={setIncludePolicyOnSend}
            />
          ) : null}
          <StudioComposer text={chatInput} onText={setChatInput} options={executionOptions} onOptions={setExecutionOptions} projectId={selectedId} taskId={taskTrace?.id} busy={!!taskTrace && !taskTrace.done} />
          {chatOptionsOpen ? (
            <div className="chat-options-panel">
              <p className="hint">Les outils de l’agent restent limités au dossier de ce projet. Consultez le contexte pour les permissions effectives.</p>
            <Button
              variant="ghost"
              size="sm"
              className="chat-options-toggle"
              disabled={!selectedId}
              onClick={async () => {
                if (!selectedId) return;
                try {
                  await api.handoffSession({
                    session_id: `code-studio-${selectedId}`,
                    target_model: handoffModel.trim() || undefined,
                    target_provider: handoffProvider.trim() || undefined,
                    task_id: taskTrace?.id || undefined,
                  });
                  setStatus("Handoff modèle envoyé.");
                } catch (e) {
                  setError(String(e));
                }
              }}
              title="Reprendre la session avec un autre modèle"
            >
              Reprendre avec un autre modèle
            </Button>
              <label className="field">
                <span>Livraison message (tâche en cours)</span>
                <div className="input-group field-input-group">
                  <span className="input-group-addon">Envoi</span>
                  <select
                    className="input-group-field"
                    value={activeTask ? chatDeliveryMode : "immediate"}
                    disabled={!activeTask}
                    onChange={(e) =>
                      setChatDeliveryMode(e.target.value as "immediate" | "steering" | "follow_up")
                    }
                  >
                    <option value="immediate">Immédiat (nouvelle tâche)</option>
                    <option value="steering">Steering (après le tour LLM courant)</option>
                    <option value="follow_up">Follow-up (après fin du travail)</option>
                  </select>
                </div>
              </label>
              <p className="hint">
                Pendant une tâche, Follow-up crée par défaut un ticket pour suivre chaque évolution dans le Kanban. Choisissez Steering pour donner une consigne à la tâche active sans créer de ticket. Utilisez <code>@chemin/relatif</code> pour citer un fichier.
              </p>
              <label className="field">
                <span>Handoff provider (optionnel)</span>
                <Input type="text" value={handoffProvider} onChange={(e) => setHandoffProvider(e.target.value)} />
              </label>
              <label className="field">
                <span>Handoff modèle (optionnel)</span>
                <Input type="text" value={handoffModel} onChange={(e) => setHandoffModel(e.target.value)} placeholder="gpt-4o-mini, qwen3:8b, ..." />
              </label>
              <label className="field checkbox-field">
                <span>Incognito (ne pas promouvoir en mémoire)</span>
                <Checkbox checked={chatIncognito} onChange={(e) => setChatIncognito(e.target.checked)} />
              </label>
              <div className="btn-group code-mode-strip" role="group" aria-label="Mode Code Studio">
                {CODE_MODE_OPTIONS.map((o) => (
                  <button
                    key={o.value}
                    type="button"
                    className={`btn-group-item ${codeMode === o.value ? "active" : ""}`}
                    title={o.hint}
                    onClick={() => setCodeMode(o.value)}
                  >
                    {o.label}
                  </button>
                ))}
              </div>
              <label className="field chat-policy-hint-field">
                <span>Consigne ponctuelle (optionnel, un envoi)</span>
                <Input
                  type="text"
                  value={policyHintOneShot}
                  onChange={(e) => setPolicyHintOneShot(e.target.value)}
                  placeholder="Ex. ne pas toucher au dossier legacy/…"
                  spellCheck={false}
                />
              </label>
              <label
                className="field-inline delegate-single"
                title="Désactivé (défaut) : le chef de projet doit router la demande via delegate_to_agent vers un spécialiste. Activé : une seule passe sans sous-agents."
              >
                <Checkbox
                  checked={delegateSingleLevel}
                  onChange={(e) => setDelegateSingleLevel(e.target.checked)}
                />
                <span>Délégation simple (sans sous-agents)</span>
              </label>
              <label className="field-inline delegate-single">
                <Checkbox
                  checked={autoApplyDesign}
                  onChange={(e) => setAutoApplyDesign(e.target.checked)}
                />
                <span>Auto-apply DESIGN.md ({parsedDesignDoc.status})</span>
              </label>
              {autoApplyDesign && designHint ? (
                <p className="hint chat-design-hint" title={designHint}>
                  Design actif: {designHint}
                </p>
              ) : null}
              <details open={buildLogOpen} onToggle={(e) => setBuildLogOpen((e.currentTarget as HTMLDetailsElement).open)}>
                <summary className="pane-title">Journal de build</summary>
                <pre className="build-pre">{buildLog || "—"}</pre>
              </details>
            </div>
          ) : null}
          </div>
          {selectedId&&<><label><input type="checkbox" checked={autoMode} onChange={e=>setAutoMode(e.target.checked)}/> Application autonome · projet vide</label><RunStatus project={selectedId} onChange={job=>setRunningProject(job?.status==='running'?selectedId:null)}/></>}
          <div className="input-group input-group--textarea chat-form">
            <Textarea
              className="input-group-field input-group-field--textarea"
              aria-label="Message à l’agent"
              rows={3}
              value={chatInput}
              onChange={(e) => setChatInput(e.target.value)}
              placeholder={selectedId ? "Demandez une modification… @ pour citer un fichier" : "Ouvrez un projet pour commencer"}
              onKeyDown={(e) => {
                if (e.key === "ArrowDown" && /^\/\w*$/.test(chatInput)) { const palette = document.getElementById("studio-action-list"); if (palette) { e.preventDefault(); palette.focus(); return; } }
                if (e.key === "Escape" && /^\/\w*$/.test(chatInput)) { e.preventDefault(); setChatInput(""); return; }
                if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void onSendChat();
                }
              }}
            />
            <div className="input-group-append">
              <Button variant="default" className="composer-send" aria-label={chatSendBusy ? "Envoi en cours" : "Envoyer"} title="Envoyer (Ctrl + Entrée)" disabled={!selectedId || chatSendBusy || !chatInput.trim()} onClick={() => void onSendChat()}>
                <ArrowUp size={19} aria-hidden="true" />
              </Button>
            </div>
          </div>
          <div className="chat-controls-row">
            <label className="composer-agent"><Bot size={15} aria-hidden="true" /><span>Agent</span><Select aria-label="Rôle agent" value={agent} onChange={event => setAgent(event.target.value)}>{AGENT_OPTIONS.map(option => <option key={option.value || "auto"} value={option.value}>{option.label}</option>)}</Select></label>

            <Button
              variant="ghost"
              size="sm"
              className="chat-options-toggle"
              onClick={() => {
                setChatOptionsOpen((v) => !v);
                if (!chatOptionsOpen) requestAnimationFrame(() => document.querySelector(".chat-options-panel")?.scrollIntoView({ block: "nearest" }));
              }}
              aria-expanded={chatOptionsOpen}
              title="Afficher ou masquer les options avancées"
            >
              {chatOptionsOpen ? "Masquer options" : "Options"}
            </Button>
            <p className="kbd-hint">
              Raccourci : <kbd>Ctrl</kbd>+<kbd>Entrée</kbd>
            </p>
          </div>
        </div> : null}
      </aside>
      </div>
    </div>
      <MobileWorkspaceNav active={mainSplit === "chat" ? "chat" : centerTab === "editor" || centerTab === "preview" ? centerTab : null} onSelect={view => { if (view === "chat") setMainSplit("chat"); else { setCenterTab(view); setMainSplit("center"); } }} />

      {taskDetailForId ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setTaskDetailForId(null)}
          onKeyDown={(e) => e.key === "Escape" && setTaskDetailForId(null)}
        >
          <div
            className="modal-card modal-card--task-detail"
            role="dialog"
            aria-modal="true"
            aria-labelledby="task-detail-title"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="modal-card-head">
              <h3 id="task-detail-title">Détail de la tâche</h3>
              <Button variant="secondary" size="sm" onClick={() => setTaskDetailForId(null)}>
                Fermer
              </Button>
            </div>
            <div className="task-detail-scroll">
              {taskDetailLoading ? <p className="hint">Chargement…</p> : null}
              {!taskDetailLoading && taskDetailPayload ? (
                <>
                  <div className="task-detail-tabs" role="tablist" aria-label="Navigation détail tâche">
                    {[
                      { id: "events", label: "Événements" },
                      { id: "progress", label: "Progression" },
                      { id: "workflow", label: "Workflow" },
                      { id: "summary", label: "Résumé" },
                    ].map((tab) => (
                      <Button
                        key={tab.id}
                        variant="ghost"
                        size="sm"
                        role="tab"
                        aria-selected={taskDetailTab === tab.id}
                        className={`task-detail-tab ${taskDetailTab === tab.id ? "is-active" : ""}`}
                        onClick={() => setTaskDetailTab(tab.id as typeof taskDetailTab)}
                      >
                        {tab.label}
                      </Button>
                    ))}
                  </div>
                  {taskDetailTab === "summary" ? (
                    <section className="task-detail-section">
                      <h4>Résumé</h4>
                      <details><summary>Outils, règles et skills de cette tâche</summary><AgentCapabilitiesTable projectId={selectedId} taskId={taskDetailPayload.task.task_id} /></details>
                      <TaskOutcomeSummary outcome={taskDetailPayload.task.outcome} status={taskDetailPayload.task.status} />
                      <TaskArtifactsPanel key={taskDetailPayload.task.task_id} taskId={taskDetailPayload.task.task_id} />
                      <TaskRecoveryPanel key={`recovery-${taskDetailPayload.task.task_id}`} taskId={taskDetailPayload.task.task_id} />
                      <p>
                        <code>{taskDetailPayload.task.task_id}</code> — {formatTaskStatusFr(taskDetailPayload.task.status)}
                      </p>
                      {taskDetailLiveMode ? (
                        <p className="hint">
                          Flux live: <strong>{taskDetailLiveMode === "sse" ? "SSE (/api/events)" : "polling fallback"}</strong>
                        </p>
                      ) : null}
                      {taskDetailPayload.task.assigned_agent ? (
                        <p className="hint">Agent assigné : {taskDetailPayload.task.assigned_agent}</p>
                      ) : null}
                      {taskDetailPayload.task.failure_detail ? (
                        <pre className="task-detail-failure">{taskDetailPayload.task.failure_detail}</pre>
                      ) : null}
                    </section>
                  ) : null}
                  {taskDetailTab === "workflow" ? (
                    <section className="task-detail-section">
                      <h4>Workflow / sous-agents</h4>
                      <TaskDetailWorkflowView
                        events={taskDetailPayload.events}
                        rootTaskId={taskDetailPayload.task.task_id}
                      />
                    </section>
                  ) : null}
                  {taskDetailTab === "progress" ? (
                    <section className="task-detail-section">
                      <h4>Progression</h4>
                      {(() => {
                        const mergedProgress = mergeProgressWithEventProgress(
                          taskDetailPayload.task.progress ?? [],
                          taskDetailPayload.events,
                          taskDetailPayload.task.task_id,
                        );
                        return mergedProgress.length > 0 ? (
                          <TaskDetailProgressView
                            progress={mergedProgress}
                            rootTaskId={taskDetailPayload.task.task_id}
                          />
                        ) : (
                          <p className="hint">Aucune entrée de progression.</p>
                        );
                      })()}
                    </section>
                  ) : null}
                  {taskDetailTab === "events" ? (
                    <section className="task-detail-section">
                      <h4>Événements</h4>
                      {taskDetailPayload.events.length === 0 ? (
                        <p className="hint">Aucun événement.</p>
                      ) : (
                        <TaskDetailEventsGrouped
                          events={taskDetailPayload.events}
                          rootTaskId={taskDetailPayload.task.task_id}
                        />
                      )}
                    </section>
                  ) : null}
                </>
              ) : null}
            </div>
          </div>
        </div>
      ) : null}

      {forkDialog?.open ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setForkDialog(null)}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-fork-title"
            tabIndex={-1}
            // eslint-disable-next-line jsx-a11y/no-autofocus
            autoFocus
            onClick={(e) => e.stopPropagation()}
            onKeyDown={(e) => e.key === "Escape" && setForkDialog(null)}
          >
            <h3 id="modal-fork-title">Nouvelle branche de conversation</h3>
            <p className="hint">
              Point de fork: message #{forkDialog.index + 1}. Une nouvelle tâche sera créée avec un contexte
              tronqué jusqu’à ce point.
            </p>
            <label className="field">
              <span>Instruction initiale</span>
              <Textarea
                value={forkInitialInstruction}
                onChange={(e) => setForkInitialInstruction(e.target.value)}
                rows={5}
                spellCheck={false}
              />
            </label>
            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setForkDialog(null)}>
                Annuler
              </Button>
              <Button
                variant="default"
                disabled={!forkInitialInstruction.trim()}
                onClick={() => void onCreateFork()}
              >
                Créer la branche
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {modalLoadOpen ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setModalLoadOpen(false)}
          onKeyDown={(e) => e.key === "Escape" && setModalLoadOpen(false)}
        >
          <div
            className="modal-card"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-load-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="modal-load-title">Charger un projet</h3>
            <p className="hint">Sélectionnez un projet existant sur ce poste (via le daemon).</p>
            {projects.length === 0 ? (
              <p className="hint">Aucun projet — créez-en un d’abord.</p>
            ) : (
              <ul className="project-list modal-project-list">
                {projects.map((p) => (
                  <li key={p.id} className="project-list-row">
                    <Button
                      variant="ghost"
                      size="sm"
                      className={`project-item ${p.id === selectedId ? "active" : ""}`}
                      data-testid={`studio-project-${p.id}`}
                      onClick={() => {
                        if (p.id !== selectedId && !confirmDiscardDrafts()) return;
                        setSelectedId(p.id);
                        setCenterTab("dashboard");
                        setModalLoadOpen(false);
                      }}
                    >
                      <span className="project-name">{p.name}</span>
                      <span className="project-id">{p.id.slice(0, 8)}…</span>
                    </Button>
                    <Button
                      variant="danger"
                      size="sm"
                      className="project-delete-btn"
                      aria-label={`Supprimer le projet ${p.name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        openDeleteProjectDialog(p);
                      }}
                    >
                      Supprimer
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setModalLoadOpen(false)}>
                Fermer
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {modalCreateOpen ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => setModalCreateOpen(false)}
          onKeyDown={(e) => e.key === "Escape" && setModalCreateOpen(false)}
        >
          <div
            className="modal-card modal-card--wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-create-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="modal-create-title">Nouveau projet</h3>
            <p className="hint">Un dépôt Git local est initialisé automatiquement dans le dossier du projet.</p>
            <label className="field">
              <span>Nom du projet</span>
              <Input
                value={newProjectName}
                onChange={(e) => setNewProjectName(e.target.value)}
                placeholder="Ex. Landing vitrine"
              />
            </label>
            <div className="new-project-stack">
              <span className="field-label-like">Stack à la création (optionnel)</span>
              <StackWizard
                presetId={newStackPresetId}
                onPresetChange={onNewStackPresetSelect}
                customText={newStackCustomText}
                onCustomTextChange={setNewStackCustomText}
                addons={newStackAddons}
                onToggleAddon={toggleNewStackAddon}
                composedStack={newProjectComposedStack}
              />
            </div>
            <label className="field">
              <span>Résumé de l’application (recommandé)</span>
              <Textarea
                value={newProjectSummary}
                onChange={(e) => setNewProjectSummary(e.target.value)}
                placeholder="Décrivez ce que l’application doit faire : public, fonctionnalités, contraintes. Sert de base au plan (CODE_STUDIO_PLAN.md), au DESIGN.md et au contexte agent."
                rows={5}
                spellCheck={false}
              />
            </label>
            <div className="modal-actions">
              <Button variant="secondary" onClick={() => setModalCreateOpen(false)}>
                Annuler
              </Button>
              <Button variant="default" onClick={() => void onCreateProject()}>
                Créer
              </Button>
            </div>
          </div>
        </div>
      ) : null}

      {deleteProjectDialog ? (
        <div
          className="modal-backdrop"
          role="presentation"
          onClick={() => !deleteProjectBusy && setDeleteProjectDialog(null)}
          onKeyDown={(e) => e.key === "Escape" && !deleteProjectBusy && setDeleteProjectDialog(null)}
        >
          <div
            className="modal-card modal-card--wide"
            role="dialog"
            aria-modal="true"
            aria-labelledby="modal-delete-project-title"
            onClick={(e) => e.stopPropagation()}
          >
            <h3 id="modal-delete-project-title">Supprimer le projet</h3>
            <p>
              <strong>{deleteProjectDialog.name}</strong>
              <code className="studio-delete-id">{deleteProjectDialog.id.slice(0, 8)}…</code>
            </p>
            <p className="hint">Le dossier du projet sur ce poste sera effacé (y compris le dépôt Git local).</p>
            {deletePrecheckLoading ? (
              <p className="hint">Analyse Git…</p>
            ) : deletePrecheck ? (
              <>
                {deletePrecheck.note_no_upstream ? (
                  <p className="hint studio-delete-note">
                    Branche locale sans suivi distant — impossible de vérifier si des commits ont été poussés. Si vous utilisez
                    un dépôt distant, configurez le suivi puis <code>git push</code> avant de supprimer.
                  </p>
                ) : null}
                {deletePrecheck.worktree_dirty ? (
                  <p className="hint studio-delete-warn">
                    <strong>Attention :</strong> des fichiers ne sont pas commités. Vous perdrez ces modifications si vous
                    supprimez sans sauvegarder.
                  </p>
                ) : null}
                {deletePrecheck.has_upstream &&
                deletePrecheck.commits_ahead_of_upstream != null &&
                deletePrecheck.commits_ahead_of_upstream > 0 ? (
                  <p className="hint studio-delete-warn">
                    <strong>Attention :</strong> {deletePrecheck.commits_ahead_of_upstream} commit(s) ne sont pas encore
                    poussés vers le distant.
                  </p>
                ) : null}
                {deletePrecheck.requires_force ? (
                  <>
                    <p className="hint">Pour sauvegarder dans Git avant suppression, dans un terminal à la racine du projet :</p>
                    <pre className="studio-delete-git-help">
                      {`git add -A
git status
git commit -m "Sauvegarde avant suppression"
git push`}
                    </pre>
                  </>
                ) : null}
              </>
            ) : null}
            <div className="modal-actions">
              <Button
                variant="secondary"
                disabled={deleteProjectBusy}
                onClick={() => setDeleteProjectDialog(null)}
              >
                Annuler
              </Button>
              {!deletePrecheckLoading && deletePrecheck?.requires_force ? (
                <Button
                  variant="danger"
                  disabled={deleteProjectBusy || !deletePrecheck}
                  onClick={() => void onConfirmDeleteProject(true)}
                >
                  {deleteProjectBusy ? "Suppression…" : "Supprimer quand même"}
                </Button>
              ) : (
                <Button
                  variant="danger"
                  disabled={deleteProjectBusy || deletePrecheckLoading || !deletePrecheck}
                  onClick={() => void onConfirmDeleteProject(false)}
                >
                  {deleteProjectBusy ? "Suppression…" : "Supprimer"}
                </Button>
              )}
            </div>
          </div>
        </div>
      ) : null}
    </div>
    </>
  );
}
