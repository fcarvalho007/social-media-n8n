import { useQueryClient } from '@tanstack/react-query';
import { shouldOpenPublicationHistory } from '@/lib/manual-create/publicationCompletion';
import { useState, useRef, useMemo, useCallback, useEffect } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { PostFormat, getNetworkFromFormat, getFormatConfig } from '@/types/social';
import { usePublishingQuota } from '@/hooks/usePublishingQuota';
import { CompactModeBadge } from '@/components/CompactModeBadge';
import { DevHelper } from '@/components/DevHelper';

import { Button } from '@/components/ui/button';
import { toast } from 'sonner';
import { ArrowLeft, Eye, Maximize2, Smartphone } from 'lucide-react';
import { cn } from '@/lib/utils';
import { StepProgress } from '@/components/manual-post/StepProgress';
import { ValidationSidebar } from '@/components/manual-post/ValidationSidebar';
import { useAutoSave } from '@/hooks/useAutoSave';
import { MarcaDoRascunho } from '@/components/drafts/MarcaDoRascunho';
import { chaveRecuperacao } from '@/lib/recuperacaoLocal';
import { useProjeto } from '@/contexts/ProjetoContext';
import { MediaValidationResult } from '@/lib/mediaValidation';
import { renderFormatPreview, getNetworkIcon } from '@/lib/manual-create/previewRenderer';
import { RecoveryBanner } from '@/components/manual-post/steps/RecoveryBanner';
import { QuotaWarningBanner } from '@/components/manual-post/steps/QuotaWarningBanner';

import { ManualCreateModals } from '@/components/manual-post/steps/ManualCreateModals';
import { Drawer, DrawerContent, DrawerHeader, DrawerTitle } from '@/components/ui/drawer';
import { ChevronRight } from 'lucide-react';
import { NetworkFormatSelector } from '@/components/manual-post/NetworkFormatSelector';
import { useActiveSection } from '@/hooks/useActiveSection';
import { useGuidedFlow } from '@/hooks/manual-create/useGuidedFlow';
import { useIdleDetection } from '@/hooks/manual-create/useIdleDetection';
import { useKeyboardShortcuts } from '@/hooks/manual-create/useKeyboardShortcuts';
import { GlobalProgressBar } from '@/components/manual-post/ui/GlobalProgressBar';
import { KeyboardShortcutsDialog } from '@/components/manual-post/KeyboardShortcutsDialog';
import { getMediaRequirements, getEffectiveMinMedia } from '@/lib/formatValidation';

import { useSmartValidation } from '@/hooks/useSmartValidation';
import { usePublishWithProgress } from '@/hooks/usePublishWithProgress';

import { useMediaManager } from '@/hooks/manual-create/useMediaManager';
import { useStepper } from '@/hooks/manual-create/useStepper';
import { useDraftRecovery } from '@/hooks/manual-create/useDraftRecovery';
import { useMediaUpload } from '@/hooks/manual-create/useMediaUpload';
import { useImageCompression } from '@/hooks/manual-create/useImageCompression';
import { usePublishOrchestrator } from '@/hooks/manual-create/usePublishOrchestrator';
import { Step2MediaCard } from '@/components/manual-post/steps/Step2MediaCard';
import { Step3CaptionCard } from '@/components/manual-post/steps/Step3CaptionCard';
import type { NetworkCaptionEditorHandle } from '@/components/manual-post/NetworkCaptionEditor';
import { NetworkOptionsCard, NetworkOptionsCardHandle } from '@/components/manual-post/steps/NetworkOptionsCard';
import { PublishActionsCard } from '@/components/manual-post/steps/PublishActionsCard';
import { Step3ScheduleCard } from '@/components/manual-post/steps/Step3ScheduleCard';
import { PreviewPanel } from '@/components/manual-post/steps/PreviewPanel';
import { createDefaultNetworkOptions, normalizeNetworkOptions } from '@/types/networkOptions';
import { detectImageAspectRatio as detectImageAspectRatioExt, detectVideoAspectRatio as detectVideoAspectRatioExt } from '@/hooks/manual-create/mediaAspectDetection';
import { AiUploadAssistantCard, AiUploadAssistantStatus } from '@/components/manual-post/ai/AiUploadAssistantCard';
import { CaptionRewritePreviewDialog } from '@/components/manual-post/ai/CaptionRewritePreviewDialog';
import { HashtagSuggestions } from '@/components/manual-post/ai/HashtagSuggestions';
import { EditorialInsightBanner } from '@/components/manual-post/ai/EditorialInsightBanner';
import { VideoToolsReviewDialog } from '@/components/manual-post/ai/VideoToolsReviewDialog';
import type { ToneAction } from '@/components/manual-post/ai/CaptionToneToolbar';
import type { AccountInsight, CaptionRewriteMetadata, CaptionRewriteTone, EditorialAssistantResult, SuggestedHashtag } from '@/types/aiEditorial';
import { supabase } from '@/integrations/supabase/client';
import { useAiPreferences } from '@/hooks/ai/useAiPreferences';
import { useAICredits } from '@/hooks/useAICredits';
import { AI_CREDIT_COSTS } from '@/config/aiCreditCosts';
import { aiService } from '@/services/ai/aiService';
import { useAuth } from '@/contexts/AuthContext';
import { generateSafeStoragePath } from '@/lib/fileNameSanitizer';
import { applySafety, getHashtagsFromText, normalizeHashtag as normalizeSuggestedHashtag } from '@/lib/hashtags/safety';
import { extractVideoFrame } from '@/lib/media/videoFrameExtractor';
import { combineDateAndTime } from '@/lib/scheduling/time';
// `extractVideoFrame` foi consolidado em '@/lib/media/videoFrameExtractor'.
// Este componente já não o usava localmente.

// Aspect-ratio helpers were moved to '@/hooks/manual-create/mediaAspectDetection'.
// Local aliases keep call sites unchanged inside this file.
const detectImageAspectRatio = detectImageAspectRatioExt;
const detectVideoAspectRatio = detectVideoAspectRatioExt;

const getMediaSignature = (files: File[]) =>
  files.map((file) => `${file.name}:${file.size}:${file.type}:${file.lastModified}`).join('|');

const normalizeHashtag = (value: string) => {
  const clean = value
    .trim()
    .replace(/^#+/, '')
    .replace(/\s+/g, '')
    .replace(/[^\p{L}\p{N}_]/gu, '');

  return clean ? `#${clean}` : '';
};

const getUniqueHashtags = (result: EditorialAssistantResult) => {
  const existing = new Set((result.base_caption.match(/#[\p{L}\p{N}_]+/gu) ?? []).map((tag) => tag.toLowerCase()));
  const tags = [
    ...(result.hashtags?.reach ?? []),
    ...(result.hashtags?.niche ?? []),
    ...(result.hashtags?.brand ?? []),
  ];

  return Array.from(new Set(tags.map(normalizeSuggestedHashtag).filter(Boolean)))
    .filter((tag) => !existing.has(tag.toLowerCase()));
};

const SUPPORTED_ASSISTANT_VIDEO_TYPES = new Set(['video/mp4', 'video/quicktime', 'video/webm']);

const getVideoDuration = (file: File) => new Promise<number>((resolve, reject) => {
  const url = URL.createObjectURL(file);
  const video = document.createElement('video');
  video.preload = 'metadata';
  video.onloadedmetadata = () => {
    URL.revokeObjectURL(url);
    resolve(video.duration || 0);
  };
  video.onerror = () => {
    URL.revokeObjectURL(url);
    reject(new Error('Não foi possível ler a duração do vídeo.'));
  };
  video.src = url;
});

const toDataUrl = (file: File) => new Promise<string>((resolve, reject) => {
  const reader = new FileReader();
  reader.onload = () => resolve(String(reader.result));
  reader.onerror = () => reject(reader.error ?? new Error('Não foi possível ler o ficheiro.'));
  reader.readAsDataURL(file);
});

const formatSrtTime = (seconds: number) => {
  const safe = Math.max(0, seconds || 0);
  const hh = Math.floor(safe / 3600);
  const mm = Math.floor((safe % 3600) / 60);
  const ss = Math.floor(safe % 60);
  const ms = Math.floor((safe - Math.floor(safe)) * 1000);
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')},${String(ms).padStart(3, '0')}`;
};

export default function ManualCreate() {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const recoverPostId = searchParams.get('recover');
  const { instagram, linkedin, canPublish, refresh: refreshQuota, isUnlimited } = usePublishingQuota();
  const { preferences: aiPreferences, savePreferences: saveAiPreferences } = useAiPreferences();
  const { credits: aiCredits, refresh: refreshAiCredits } = useAICredits();
  const { user } = useAuth();
  const projetoCtx = useProjeto();
  const [selectedFormats, setSelectedFormats] = useState<PostFormat[]>([]);
  const [caption, setCaption] = useState('');
  const [scheduledDate, setScheduledDate] = useState<Date>();
  const [time, setTime] = useState('12:00');
  const [scheduleAsap, setScheduleAsap] = useState(true);
  // `saving` e `submitting` são agora geridos por `usePublishOrchestrator` (Fase 2).
  const [draftsDialogOpen, setDraftsDialogOpen] = useState(false);
  const [savedCaptionsOpen, setSavedCaptionsOpen] = useState(false);
  const [aiDialogOpen, setAiDialogOpen] = useState(false);
  const [activePreviewTab, setActivePreviewTab] = useState<string>('');
  const [mediaValidations, setMediaValidations] = useState<MediaValidationResult[]>([]);
  // Separate captions per network
  const [useSeparateCaptions, setUseSeparateCaptions] = useState(false);
  const [networkCaptions, setNetworkCaptions] = useState<Record<string, string>>({});
  const [networkOptions, setNetworkOptions] = useState(createDefaultNetworkOptions);
  const [rawTranscription, setRawTranscription] = useState('');
  const [aiMetadata, setAiMetadata] = useState<Partial<EditorialAssistantResult> | null>(null);
  const [aiAssistantStatus, setAiAssistantStatus] = useState<AiUploadAssistantStatus>('idle');
  const [aiAssistantDismissed, setAiAssistantDismissed] = useState(false);
  const [aiAssistantError, setAiAssistantError] = useState<string | null>(null);
  const [aiAssistantRetries, setAiAssistantRetries] = useState(0);
  const [assistantVideoDuration, setAssistantVideoDuration] = useState<number | null>(null);
  const [assistantGeneratedAt, setAssistantGeneratedAt] = useState<string | null>(null);
  const [aiGeneratedEdited, setAiGeneratedEdited] = useState<Record<string, boolean>>({});
  const [altText, setAltText] = useState('');
  const [altTexts, setAltTexts] = useState<Record<string, string>>({});
  const [altTextLoadingKey, setAltTextLoadingKey] = useState<string | null>(null);
  const [rewriteLoading, setRewriteLoading] = useState<ToneAction | null>(null);
  const [rewriteHistory, setRewriteHistory] = useState<Array<{ network?: ReturnType<typeof getNetworkFromFormat>; text: string }>>([]);
  const [hashtagSuggestions, setHashtagSuggestions] = useState<SuggestedHashtag[]>([]);
  const [hashtagsLoading, setHashtagsLoading] = useState(false);
  const [rewritePreview, setRewritePreview] = useState<{
    originalText: string;
    rewrittenText: string;
    tone: CaptionRewriteTone;
    network?: ReturnType<typeof getNetworkFromFormat>;
  } | null>(null);
  const [activeInsight, setActiveInsight] = useState<AccountInsight | null>(null);
  const [classifiedPostCount, setClassifiedPostCount] = useState(0);
  const [insightDismissedThisSession, setInsightDismissedThisSession] = useState(false);
  const [insightQuestions, setInsightQuestions] = useState<string[]>([]);
  const [insightQuestionLoading, setInsightQuestionLoading] = useState(false);
  const [videoToolsLoadingAction, setVideoToolsLoadingAction] = useState<string | null>(null);
  const [videoToolsReview, setVideoToolsReview] = useState<
    | { type: 'chapters'; items: Array<{ time: string; title: string }> }
    | { type: 'quotes'; items: Array<{ time: string; text: string }> }
    | null
  >(null);
  const mediaSectionRef = useRef<HTMLDivElement>(null);
  const captionEditorRef = useRef<NetworkCaptionEditorHandle>(null);
  const networkOptionsRef = useRef<NetworkOptionsCardHandle>(null);
  const aiMediaSignatureRef = useRef('');
  const autoAltTextSignatureRef = useRef('');

  // ── Phase 1 hook: media state + DnD ────────────────────────────────────
  const mediaManager = useMediaManager();
  const {
    mediaFiles,
    mediaPreviewUrls,
    mediaSources,
    mediaAspectRatios,
    activeId,
    setMediaFiles,
    setMediaPreviewUrls,
    setMediaSources,
    setMediaAspectRatios,
    sensors,
    handleDragStart,
    handleDragCancel,
    handleDragEnd,
    moveMedia,
    removeMedia,
  } = mediaManager;

  // Image compression flow (oversized images for Instagram).
  // Encapsulated in a single hook — see `useImageCompression`.
  const compression = useImageCompression({ maxSizeMB: 4 });

  // Publishing hook with 2-phase progress
  const { 
    progress: publishProgress, 
    isPublishing: publishing, 
    publish: executePublish, 
    resetProgress,
    getCompletedPublication,
    cancelPublishing
  } = usePublishWithProgress();
  
  const publicationQueryClient = useQueryClient();
  const lastRedirectedPublicationRef = useRef<string | null>(null);
  const handlePublishComplete = useCallback(async () => {
    const completed = getCompletedPublication();
    if (!shouldOpenPublicationHistory(completed, lastRedirectedPublicationRef.current)) return;
    lastRedirectedPublicationRef.current = completed.id;
    await Promise.all([
      publicationQueryClient.invalidateQueries({ queryKey: ['publication-attempts'] }),
      publicationQueryClient.invalidateQueries({ queryKey: ['publication-posts'] }),
    ]);
    resetProgress();
    navigate('/publication-history?tab=all');
  }, [getCompletedPublication, publicationQueryClient, resetProgress, navigate]);

  // State for cancellation
  const [isCancellingPublish, setIsCancellingPublish] = useState(false);
  
  // Duplicate detection state
  const [duplicateWarning, setDuplicateWarning] = useState<{ id: string; created_at: string; selected_networks: string[] | null; status: string | null } | null>(null);
  const [pendingPublishParams, setPendingPublishParams] = useState<Parameters<typeof executePublish>[0] | null>(null);


  // Note: showValidation state was removed — smartValidation.canPublish + validationSheetOpen
  // are now the single source of truth for the publish gate.

  // ── Phase 1 hook: stepper (must come before useDraftRecovery so its setters
  //    can be passed in) ───────────────────────────────────────────────────
  // mediaRequirements is computed below; for canAdvance flags we re-derive
  // the minimal info inline to avoid a forward reference.
  const _minMediaForStepper = useMemo(
    () => getEffectiveMinMedia(selectedFormats),
    [selectedFormats],
  );
  const stepper = useStepper({
    canAdvanceToStep2: selectedFormats.length > 0,
    canAdvanceToStep3: mediaFiles.length >= _minMediaForStepper,
  });
  const {
    currentStep,
    visitedSteps,
    setCurrentStep,
    setVisitedSteps,
    goToStep,
    nextStep,
    previousStep,
  } = stepper;

  // ── Phase 1 hook: draft + recovery ─────────────────────────────────────
  const recovery = useDraftRecovery({
    recoverPostId,
    setCaption,
    setUseSeparateCaptions,
    setNetworkCaptions,
    setNetworkOptions,
    setRawTranscription,
    setAiMetadata,
    setMediaPreviewUrls,
    setMediaSources,
    setMediaFiles,
    setMediaAspectRatios,
    setSelectedFormats,
    setScheduleAsap,
    setScheduledDate,
    setTime,
    setVisitedSteps,
    setCurrentStep,
  });
  const {
    isRecovering,
    recoveredPostId,
    setRecoveredPostId,
    currentDraftId,
    setCurrentDraftId,
    handleLoadDraft,
    rascunhoCarregado,
  } = recovery;

  // Auto-save hook
  const { lastSaved, isSaving: isAutoSaving, hasUnsavedChanges } = useAutoSave({
    caption,
    networkCaptions,
    useSeparateCaptions,
    networkOptions,
    selectedFormats,
    mediaUrls: mediaPreviewUrls,
    scheduledDate: scheduledDate?.toISOString(),
    time,
    scheduleAsap,
    rawTranscription,
    aiMetadata,
  }, {
    enabled: !!user && (selectedFormats.length > 0 || caption.length > 0),
    // Local copy isolated per user + project + draft.
    key: chaveRecuperacao(user?.id ?? 'anon', 'social', currentDraftId?.startsWith('autosave-') ? null : currentDraftId, rascunhoCarregado ? rascunhoCarregado.project_id : projetoCtx.projetoId),
  });

  // Compute media requirements based on selected formats.
  // O `minMedia` é sobrescrito pelo *efectivo* (ver getEffectiveMinMedia)
  // para que carrosséis e PDFs comuniquem ≥2 ficheiros à UI (Step2 microcopy,
  // validação de progressive disclosure, etc.).
  const mediaRequirements = useMemo(() => {
    const base = getMediaRequirements(selectedFormats);
    return { ...base, minMedia: getEffectiveMinMedia(selectedFormats) };
  }, [selectedFormats]);

  // ── Phase 1 hook: media upload + video validation ──────────────────────
  // Owns isUploading/uploadProgress, video validation modal state, and the
  // handleMediaUpload / handleVideoValidationContinue / handleVideoValidationCancel
  // handlers. Mutates carousel state via the setters from useMediaManager.
  const upload = useMediaUpload({
    selectedFormats,
    mediaFiles,
    mediaPreviewUrls,
    mediaRequirements,
    setMediaFiles,
    setMediaPreviewUrls,
    setMediaSources,
    setMediaAspectRatios,
    setMediaValidations,
  });
  const {
    uploadProgress,
    isUploading,
    setUploadProgress,
    setIsUploading,
    videoValidationModalOpen,
    videoValidationIssues,
    pendingVideoFiles,
    setVideoValidationModalOpen,
    handleMediaUpload,
    handleVideoValidationContinue,
    handleVideoValidationCancel,
  } = upload;

  // Mobile bottom-sheet state for the validation panel
  const [validationSheetOpen, setValidationSheetOpen] = useState(false);

  // Modal de descoberta de atalhos de teclado (aberto via "?")
  const [shortcutsDialogOpen, setShortcutsDialogOpen] = useState(false);

  // Progressive disclosure: secção 1 começa active; outras inactive (ou
  // complete quando carregadas via rascunho — gerido pelos handlers de
  // navegação do stepper).
  const { activeSection, activate } = useActiveSection('networks');

  // Modo guiado (transições cinematográficas entre secções).
  const guided = useGuidedFlow();
  // Garante que cada transição automática só dispara uma vez por sessão.
  const guidedFiredRef = useRef<Set<string>>(new Set());

  // Sincroniza foco com stepper: ao avançar para passo > 1 com formatos
  // escolhidos, a secção 'networks' liberta foco automaticamente e passa a
  // complete. Ao voltar a passo 1, foca novamente 'networks'.
  useEffect(() => {
    if (currentStep === 1 && activeSection !== 'networks') {
      activate('networks');
      return;
    }
    if (currentStep === 2 && activeSection !== 'media' && selectedFormats.length > 0) {
      activate('media');
      return;
    }
    if (currentStep >= 3 && activeSection !== 'caption' && mediaFiles.length > 0) {
      activate('caption');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currentStep]);

  const networksState =
    selectedFormats.length === 0
      ? (activeSection === 'networks' ? 'active' : 'inactive')
      : activeSection === 'networks'
        ? 'active'
        : 'complete';

  // Derivar estado de Media e Caption para o padrão progressive disclosure.
  // Cálculo inicial (mediaState/captionState) é feito mais abaixo no componente
  // depois de termos `mediaRequirements` (que depende de `selectedFormats`).

  // Combine date + time into a single Date for validation (Lisbon local time).
  // Usa helper centralizado para tolerar formatos inesperados (HH:mm:ss, etc.).
  const effectiveScheduledDate = useMemo(
    () => combineDateAndTime(scheduledDate ?? null, time),
    [scheduledDate, time],
  );

  // Smart pre-validation (real-time)
  const smartValidation = useSmartValidation({
    selectedFormats,
    caption,
    networkCaptions,
    useSeparateCaptions,
    networkOptions,
    mediaFiles,
    hashtags: [],
    scheduledDate: effectiveScheduledDate,
    scheduleAsap,
    enabled: selectedFormats.length > 0,
    fixHelpers: {
      setCaption,
      setNetworkCaption: (network, next) => {
        setNetworkCaptions(prev => ({ ...prev, [network]: next }));
      },
      setMediaFiles,
      focusCaption: (network) => captionEditorRef.current?.focusCaption(network),
      focusNetworkOption: (network, field) => networkOptionsRef.current?.focusField(network, field),
    },
  });

  const maxLength = mediaRequirements.maxCaptionLength;
  const captionLength = caption.length;

  // Get unique networks from selected formats
  const selectedNetworks = useMemo(() => {
    const networks = new Set(selectedFormats.map(f => getNetworkFromFormat(f)));
    return Array.from(networks);
  }, [selectedFormats]);

  useEffect(() => {
    if (!user?.id || !aiPreferences.insights_enabled || insightDismissedThisSession) {
      setActiveInsight(null);
      return;
    }

    let cancelled = false;
    const loadInsight = async () => {
      const { count } = await supabase
        .from('posts')
        .select('id', { count: 'exact', head: true })
        .eq('user_id', user.id)
        .eq('status', 'published')
        .not('performance_classification', 'is', null)
        .gte('published_at', new Date(Date.now() - 90 * 24 * 60 * 60 * 1000).toISOString());
      if (cancelled) return;
      setClassifiedPostCount(count ?? 0);
      if ((count ?? 0) < 30) {
        setActiveInsight(null);
        return;
      }

      const now = new Date().toISOString();
      let query = supabase
        .from('account_insights' as any)
        .select('*')
        .eq('user_id', user.id)
        .eq('never_show', false)
        .or(`dismissed_until.is.null,dismissed_until.lt.${now}`)
        .order('confidence', { ascending: false })
        .limit(5);
      const { data } = await query;
      if (cancelled) return;
      const mutedTypes = new Set(aiPreferences.muted_insight_types ?? []);
      const selected = ((data ?? []) as unknown as AccountInsight[])
        .filter((insight) => !mutedTypes.has(insight.insight_type))
        .find((insight) => !insight.network || selectedNetworks.length === 0 || selectedNetworks.includes(insight.network)) ?? null;
      setActiveInsight(selected);
    };

    loadInsight();
    return () => { cancelled = true; };
  }, [aiPreferences.insights_enabled, aiPreferences.muted_insight_types, insightDismissedThisSession, selectedNetworks, user?.id]);

  const ensureNetworkCaptions = useCallback(() => {
    setNetworkCaptions((prev) => {
      const next = { ...prev };
      selectedNetworks.forEach((network) => {
        if (!Object.prototype.hasOwnProperty.call(next, network)) {
          next[network] = caption;
        }
      });
      return next;
    });
  }, [caption, selectedNetworks]);

  useEffect(() => {
    const nextSignature = getMediaSignature(mediaFiles);
    const previousSignature = aiMediaSignatureRef.current;

    if (previousSignature && previousSignature !== nextSignature) {
      setRawTranscription('');
      setAiMetadata(null);
      setAiAssistantDismissed(false);
      setAiAssistantStatus('idle');
      setAiAssistantError(null);
      setAiAssistantRetries(0);
      setAssistantVideoDuration(null);
      setAssistantGeneratedAt(null);
      setAiGeneratedEdited({});
      setAltText('');
      setAltTexts({});
    }

    aiMediaSignatureRef.current = nextSignature;
  }, [mediaFiles]);

  useEffect(() => {
    const file = mediaFiles[0];
    if (mediaFiles.length !== 1 || !file?.type?.startsWith('video/')) return;
    let cancelled = false;
    getVideoDuration(file)
      .then((duration) => { if (!cancelled) setAssistantVideoDuration(duration); })
      .catch(() => { if (!cancelled) setAssistantVideoDuration(null); });
    return () => { cancelled = true; };
  }, [mediaFiles]);

  useEffect(() => {
    if (aiMetadata?.upload_assistant?.status === 'dismissed') {
      setAiAssistantDismissed(true);
      setAiAssistantStatus('idle');
    } else if (aiMetadata?.upload_assistant?.generated_at) {
      setAssistantGeneratedAt(aiMetadata.upload_assistant.generated_at);
      setAiAssistantStatus('done');
      setAiGeneratedEdited(Object.fromEntries(Object.entries(aiMetadata.generated_fields ?? {}).map(([key, value]) => [key, !!value.edited])));
      setHashtagSuggestions((aiMetadata.hashtag_assistant?.hashtags ?? []).map(applySafety));
    } else if (rawTranscription && rawTranscription.length >= 20) {
      setAiAssistantStatus(aiMetadata?.upload_assistant?.status === 'transcribed' ? 'generating' : 'idle');
    }
  }, [aiMetadata, rawTranscription]);

  // Update active preview tab when formats change
  useEffect(() => {
    if (selectedFormats.length > 0 && !activePreviewTab) {
      setActivePreviewTab(selectedFormats[0]);
    } else if (selectedFormats.length === 0) {
      setActivePreviewTab('');
    } else if (!selectedFormats.includes(activePreviewTab as PostFormat)) {
      setActivePreviewTab(selectedFormats[0]);
    }
  }, [selectedFormats, activePreviewTab]);

  // Progressive disclosure logic
  // Usa o mínimo *efectivo* (ver getEffectiveMinMedia) para que carrosséis
  // e PDFs exijam ≥2 ficheiros antes de avançar para o Step 3.
  const showStep2 = selectedFormats.length > 0;
  const minMediaRequired = useMemo(
    () => getEffectiveMinMedia(selectedFormats),
    [selectedFormats],
  );
  const showStep3 = mediaFiles.length >= minMediaRequired;
  // Step auto-advance + navigation now provided by useStepper hook above.
  // (currentStep, visitedSteps, setCurrentStep, setVisitedSteps, goToStep,
  //  nextStep, previousStep are all destructured from `stepper`.)

  // Estados derivados para `<SectionCard>` (progressive disclosure).
  // - 'inactive' enquanto o utilizador não chega à secção.
  // - 'active'   quando é a secção em foco.
  // - 'complete' quando há dados válidos e está fora de foco.
  const hasMedia = mediaFiles.length >= minMediaRequired;
  const hasAnyCaption = useSeparateCaptions
    ? selectedNetworks.some((n) => (networkCaptions[n] || '').trim().length > 0)
    : caption.trim().length > 0;

  // Prioridade ao foco: se a secção está em activeSection, é sempre 'active'
  // independentemente das condições showStep* (que controlam visibilidade).
  // Isto evita race conditions entre o transitionTo (que activa) e o cálculo
  // do estado derivado (que poderia devolver 'inactive' por milissegundos).
  const mediaState: 'inactive' | 'active' | 'complete' =
    activeSection === 'media'
      ? 'active'
      : !showStep2
        ? 'inactive'
        : hasMedia
          ? 'complete'
          : 'inactive';

  const captionState: 'inactive' | 'active' | 'complete' =
    activeSection === 'caption'
      ? 'active'
      : !showStep3
        ? 'inactive'
        : hasAnyCaption
          ? 'complete'
          : 'inactive';

  // Estados para Opções por rede e Agendamento (Prompt 3/4).
  // IMPORTANTE: só conta opções genuinamente editadas pelo utilizador.
  // Defaults técnicos (formatVariant: 'feed', visibility: 'public',
  // categoryId: '22', ctaType: 'learn_more') NÃO devem ser interpretados
  // como configuração — caso contrário a transição 4→5 dispara logo após
  // selecionar formatos e a Secção 5 (Agendamento) rouba foco indevidamente,
  // saltando a Média.
  const hasOptionsConfigured = useMemo(() => {
    if (selectedNetworks.length === 0) return false;
    const ig = networkOptions.instagram;
    const li = networkOptions.linkedin;
    const fb = networkOptions.facebook;
    const yt = networkOptions.youtube;
    const gb = networkOptions.googlebusiness;
    return Boolean(
      (ig?.firstComment ?? '').trim() ||
      (ig?.collaborators?.length ?? 0) > 0 ||
      (ig?.photoTags?.length ?? 0) > 0 ||
      (ig?.storyLinkUrl ?? '').trim() ||
      (ig?.storyLinkStickerText ?? '').trim() ||
      (ig?.storyLinkOverlayText ?? '').trim() ||
      (li?.firstComment ?? '').trim() ||
      (li?.mentions?.length ?? 0) > 0 ||
      li?.disableLinkPreview === true ||
      (fb?.firstComment ?? '').trim() ||
      (yt?.title ?? '').trim() ||
      (yt?.tags?.length ?? 0) > 0 ||
      gb?.ctaEnabled === true ||
      (gb?.ctaUrl ?? '').trim()
    );
  }, [networkOptions, selectedNetworks.length]);

  const optionsState: 'inactive' | 'active' | 'complete' =
    activeSection === 'network-options'
      ? 'active'
      : !showStep3
        ? 'inactive'
        : hasOptionsConfigured
          ? 'complete'
          : 'inactive';

  const scheduleState: 'inactive' | 'active' | 'complete' =
    activeSection === 'schedule'
      ? 'active'
      : !showStep3
        ? 'inactive'
        : (scheduleAsap || !!scheduledDate)
          ? 'complete'
          : 'inactive';

  // ── Contagem de secções concluídas para a barra global ────────────────
  const completedSections = [
    networksState,
    mediaState,
    captionState,
    optionsState,
    scheduleState,
  ].filter((s) => s === 'complete').length;

  // ── Modo guiado: transições only-forward ──────────────────────────────
  // Cada transição dispara uma única vez por sessão (Set ref) e respeita
  // a ordem real do fluxo: nenhuma secção pode ganhar foco se a anterior
  // não estiver realmente desbloqueada (ex.: Schedule não pode roubar foco
  // antes de existir média carregada).
  // 1 → 2 (Networks → Media)
  useEffect(() => {
    if (selectedFormats.length > 0 && !guidedFiredRef.current.has('media')) {
      guidedFiredRef.current.add('media');
      guided.transitionTo('media', () => activate('media'));
    }
  }, [selectedFormats.length, guided, activate]);

  // 2 → 3 (Media → Caption) — só quando média mínima está cumprida
  useEffect(() => {
    if (showStep3 && !guidedFiredRef.current.has('caption')) {
      guidedFiredRef.current.add('caption');
      guided.transitionTo('caption', () => activate('caption'));
    }
  }, [showStep3, guided, activate]);

  // 3 → 4 (Caption → Network Options) com debounce de 1.5s para evitar
  // disparar logo no primeiro carácter. Só corre se a Média já está cumprida.
  // ID canónico: 'network-options' (ver DESIGN_SYSTEM.md → SectionCard IDs).
  useEffect(() => {
    if (showStep3 && hasAnyCaption && !guidedFiredRef.current.has('network-options')) {
      const timer = window.setTimeout(() => {
        if (!guidedFiredRef.current.has('network-options')) {
          guidedFiredRef.current.add('network-options');
          guided.transitionTo('network-options', () => activate('network-options'));
        }
      }, 1500);
      return () => window.clearTimeout(timer);
    }
  }, [showStep3, hasAnyCaption, guided, activate]);

  // 4 → 5 (Options → Schedule) — exige média + legenda + opções reais.
  useEffect(() => {
    if (
      showStep3 &&
      hasAnyCaption &&
      hasOptionsConfigured &&
      !guidedFiredRef.current.has('schedule')
    ) {
      guidedFiredRef.current.add('schedule');
      guided.transitionTo('schedule', () => activate('schedule'));
    }
  }, [showStep3, hasAnyCaption, hasOptionsConfigured, guided, activate]);


  // Note: legacy `getValidationErrors()`/`hasErrors` removed.
  // The smart-validation panel (`smartValidation.canPublish`) is now the
  // single source of truth for blocking publication. Coverage:
  //   - format/min/max/requiresVideo/Image  → formatValidator
  //   - LinkedIn requires caption           → captionValidator (M2)
  //   - Date in the past / missing date     → scheduleValidator (M1)
  //   - Network without account mapping     → accountValidator (A1)

  // ── Phase 2 hook: orquestrador de publicação ──────────────────────────
  // Encapsula saveDraft, submitForApproval, publishNow + wrappers com gating
  // de smart-validation. Mantém estado próprio (saving/submitting).
  const orchestrator = usePublishOrchestrator({
    selectedFormats,
    selectedNetworks,
    caption,
    networkCaptions,
    useSeparateCaptions,
    networkOptions,
    mediaFiles,
    scheduledDate,
    time,
    scheduleAsap,
    recoveredPostId,
    currentDraftId,
    rawTranscription,
    aiMetadata,
    smartValidation,
    compression,
    executePublish,
    quota: { instagram, linkedin, isUnlimited, refresh: refreshQuota },
    setCurrentDraftId,
    setCaption,
    setMediaFiles,
    setMediaPreviewUrls,
    setScheduledDate,
    setTime,
    setScheduleAsap,
    setUploadProgress,
    setValidationSheetOpen,
    onDuplicateDetected: (warning, params) => {
      setDuplicateWarning(warning);
      setPendingPublishParams(params);
    },
    onNavigateAfterSubmit: () => navigate('/calendar'),
    onPublishComplete: handlePublishComplete,
  });
  const { saving, submitting } = orchestrator;
  const handleSaveDraft = orchestrator.saveDraft;
  const handlePublishWithValidation = orchestrator.publishWithValidation;
  const handleSubmitWithValidation = orchestrator.submitWithValidation;

  // ── Atalhos de teclado (Prompt 4) ────────────────────────────────────
  // Cmd/Ctrl+Enter → publica (ou abre validação se há erros bloqueantes).
  // Cmd/Ctrl+S     → guarda rascunho.
  // Cmd/Ctrl+/     → foca a secção da legenda (revela "Ajustar tom").
  // ?              → abre modal de descoberta de atalhos.
  // Esc            → fecha modais (Radix já trata da maioria).
  useKeyboardShortcuts({
    enabled: !publishing && !submitting,
    onPublish: () => {
      if (selectedFormats.length === 0) return;
      if (!smartValidation.canPublish) {
        setValidationSheetOpen(true);
        return;
      }
      handlePublishWithValidation();
    },
    onSaveDraft: () => {
      if (saving) return;
      void handleSaveDraft();
    },
    onShowShortcuts: () => setShortcutsDialogOpen(true),
    onAdjustTone: () => {
      // Foca a secção da legenda — onde vive o CaptionToneToolbar.
      // Decisão UX: scroll/focus em vez de abrir popover programaticamente,
      // para evitar acoplamento profundo com o estado interno do toolbar.
      guided.transitionTo('caption', () => activate('caption'));
    },
  });

  // ── Auto-save silencioso (Prompt 4 — revisto) ────────────────────────
  // Padrão Notion/Linear/Figma: após 60s de inactividade com trabalho em
  // curso, guarda automaticamente em background e mostra toast informativo
  // sem fricção. Cooldown 5min + signature evitam repetições redundantes.
  const hasWorkInProgress =
    selectedFormats.length > 0 || mediaFiles.length > 0 || caption.trim().length > 0;

  // Signature compacta do estado relevante — se nada mudou desde o último
  // auto-save, não disparamos novamente.
  const draftSignature = useMemo(
    () => JSON.stringify({
      f: selectedFormats,
      c: caption,
      m: mediaFiles.map((file) => `${file.name}:${file.size}`),
      d: scheduledDate,
      t: time,
    }),
    [selectedFormats, caption, mediaFiles, scheduledDate, time],
  );

  useIdleDetection({
    enabled: hasWorkInProgress && !publishing && !submitting && !saving,
    timeout: 60_000,
    cooldown: 300_000,
    signature: draftSignature,
    onIdle: () => {
      void (async () => {
        try {
          await handleSaveDraft();
          toast.info('Rascunho guardado.', {
            description: 'Disponível em Rascunhos.',
            duration: 4000,
          });
        } catch (error) {
          console.error('[ManualCreate] auto-save silencioso falhou:', error);
        }
      })();
    },
  });



  // Handler for cancelling publication
  const handleCancelPublishing = async () => {
    try {
      setIsCancellingPublish(true);
      
      // 1. Cancel the publishing process
      cancelPublishing();
      
      // 2. Save as draft automatically (if we have content)
      if (selectedFormats.length > 0 || mediaFiles.length > 0) {
        await handleSaveDraft();
      }
      
      // 3. Show success toast
      toast.success('Publicação cancelada', {
        description: 'O teu conteúdo foi guardado como rascunho. Podes editar e publicar quando quiseres.',
        duration: 5000,
      });
      
      // 4. Reset progress
      resetProgress();
    } catch (error) {
      console.error('[handleCancelPublishing] Error:', error);
      toast.error('Erro ao cancelar. Tenta novamente.');
    } finally {
      setIsCancellingPublish(false);
    }
  };


  const handleSubmitForApproval = orchestrator.submitForApproval;

  const handlePublishNow = orchestrator.publishNow;

  // Compression flow handlers — delegated to `useImageCompression`.
  // The hook owns state; this component owns side-effects (mediaFiles update,
  // chained publish call) that depend on local closures.
  const handleConfirmCompression = () => compression.runCompression(mediaFiles);

  const handleConfirmAndPublish = async () => {
    const compressed = compression.acceptCompressedFiles();
    setMediaFiles(compressed);
    await handlePublishNow(compressed);
  };

  const handleCancelCompression = () => compression.cancel();

  // Handlers for progress modal
  const handleCreateNew = () => {
    resetProgress();
    setCaption('');
    setMediaFiles([]);
    setMediaPreviewUrls([]);
    setScheduledDate(undefined);
    setTime('12:00');
    setScheduleAsap(true);
    setCurrentDraftId(null);
    setSelectedFormats([]);
    setCurrentStep(1);
    setVisitedSteps([1]);
  };

  const handleViewCalendar = () => {
    resetProgress();
    navigate('/calendar');
  };

  // Get accept types for file input - always allow both for carousel and when linkedin_document is present
  const getAcceptTypes = () => {
    if (mediaRequirements.requiresVideo) return 'video/*';
    // Always allow video for carousel formats and when linkedin_document is selected
    const hasCarouselOrDocument = selectedFormats.some(f => 
      f === 'instagram_carousel' || f === 'linkedin_document' || f === 'linkedin_post' || 
      f === 'facebook_image' || f.includes('stories')
    );
    if (hasCarouselOrDocument) return 'image/*,video/*';
    if (mediaRequirements.requiresImage) return 'image/*';
    return 'image/*,video/*';
  };

  // Build mediaItems with proper isVideo detection from File types
  const mediaItems = useMemo(() => {
    return mediaPreviewUrls.map((url, idx) => ({
      url,
      isVideo: mediaFiles[idx]?.type?.startsWith('video/') || false
    }));
  }, [mediaPreviewUrls, mediaFiles]);

  const showAiUploadAssistant = useMemo(() => {
    if (aiAssistantDismissed) return false;
    if (mediaFiles.length !== 1) return false;
    const file = mediaFiles[0];
    if (!file?.type?.startsWith('video/') || !SUPPORTED_ASSISTANT_VIDEO_TYPES.has(file.type)) return false;
    if (selectedFormats.some((format) => format.includes('carousel') || format.includes('document'))) return false;
    return selectedFormats.some((format) =>
      format.includes('video') || format.includes('reel') || format.includes('shorts') || format.includes('stories') || format === 'linkedin_post',
    );
  }, [aiAssistantDismissed, mediaFiles, selectedFormats]);

  const assistantBlockedMessage = useMemo(() => {
    if (!showAiUploadAssistant) return null;
    if (assistantVideoDuration !== null && assistantVideoDuration < 5) return 'O vídeo é demasiado curto para este assistente. Podes escrever a legenda manualmente.';
    if (assistantVideoDuration !== null && assistantVideoDuration > 600) return 'Este vídeo ultrapassa o limite de 10 minutos. Divide o vídeo em partes mais curtas.';
    if (aiCredits.credits_remaining < AI_CREDIT_COSTS.full_assistant_flow) return 'Não tens créditos suficientes para este fluxo. Podes continuar manualmente ou ver planos.';
    return null;
  }, [aiCredits.credits_remaining, assistantVideoDuration, showAiUploadAssistant]);

  const uploadAssistantMedia = useCallback(async (file: File) => {
    const { data: sessionData, error: sessionError } = await supabase.auth.getSession();
    if (sessionError || !sessionData.session) throw new Error('Sessão expirada. Inicia sessão novamente.');
    const fileName = generateSafeStoragePath(sessionData.session.user.id, file);
    const { error: uploadError } = await supabase.storage.from('pdfs').upload(fileName, file, { upsert: true });
    if (uploadError) throw uploadError;
    return supabase.storage.from('pdfs').getPublicUrl(fileName).data.publicUrl;
  }, []);

  const handleAiTranscribe = useCallback(async () => {
    const file = mediaFiles[0];
    if (!file) return;
    try {
      if (assistantBlockedMessage) {
        setAiAssistantStatus('blocked');
        setAiAssistantError(assistantBlockedMessage);
        return;
      }

      setAiAssistantStatus('transcribing');
      setAiAssistantError(null);
      const mediaUrl = await uploadAssistantMedia(file);
      const transcriptionResult = rawTranscription || await aiService.transcribeMedia(mediaUrl, {
        language: 'pt-PT',
        feature: 'upload_assistant_transcription',
        creditCostOverride: 2,
        includeSegments: true,
      });
      const transcription = typeof transcriptionResult === 'string' ? transcriptionResult : transcriptionResult.text;
      const transcriptionSegments = typeof transcriptionResult === 'string' ? aiMetadata?.transcription_segments : transcriptionResult.segments;

      if (!transcription || transcription.trim().length < 20) {
        throw new Error('Não consegui perceber o áudio do vídeo. Queres escrever a legenda manualmente?');
      }

      setRawTranscription(transcription);
      setAiMetadata(prev => ({ ...(prev ?? {}), raw_transcription: transcription, transcription_segments: transcriptionSegments, upload_assistant: { status: 'transcribed' } }));
      setAiAssistantStatus('generating');

      const systemPrompt = `És um assistente editorial para redes sociais. Recebes a transcrição de um vídeo e devolves JSON estruturado com campos prontos para publicação. Escreves em português de Portugal, tom ${aiPreferences.default_tone}. Respeitas limites de caracteres de cada rede. Nunca inventas factos que não estão na transcrição.`;
      const prompt = `Transcrição do vídeo:\n---\n${transcription}\n---\n\nContexto do utilizador:\n- Nome: ${user?.user_metadata?.full_name || user?.email || 'Utilizador'}\n- Marca: ${user?.user_metadata?.full_name || 'Marca'}\n- Hashtags de marca: ${aiPreferences.brand_hashtags.join(', ') || 'nenhuma'}\n\nDevolve APENAS JSON válido, sem texto antes ou depois, com esta estrutura exata:\n{\n  "draft_title": "título interno do rascunho, máx 60 chars",\n  "base_caption": "legenda neutra que funciona em qualquer rede, máx 500 chars",\n  "captions_per_network": {\n    "instagram": "versão para Instagram, máx 2200 chars, com quebra de linha antes do ver mais",\n    "linkedin": "versão LinkedIn, parágrafos curtos, máx 3000 chars",\n    "tiktok": "versão TikTok, direta, máx 300 chars",\n    "x": "versão X/Twitter, máx 280 chars",\n    "facebook": "versão Facebook, máx 8000 chars"\n  },\n  "hashtags_suggested": ["array de 10-15 hashtags relevantes em português, sem #"],\n  "first_comment": "primeiro comentário com pergunta ou CTA, máx 500 chars",\n  "alt_text": "descrição do conteúdo visual para acessibilidade, máx 125 chars",\n  "key_quotes": ["array de 2-3 frases citáveis extraídas da transcrição"]\n}`;

      const generated = await aiService.generateText({
        systemPrompt,
        prompt,
        responseFormat: 'json',
        model: 'smart',
        feature: 'upload_assistant_generation',
        creditCostOverride: 3,
      });
      const result = generated as EditorialAssistantResult;
      const generatedAt = new Date().toISOString();
      const suggestedTags = Array.from(new Set((result.hashtags_suggested ?? getUniqueHashtags(result).map(tag => tag.replace(/^#/, ''))).map(normalizeSuggestedHashtag).filter(Boolean)));
      const captionWithTags = [result.base_caption || '', suggestedTags.join(' ')].filter(Boolean).join('\n\n');

      setCaption(captionWithTags);
      if (useSeparateCaptions && result.captions_per_network && Object.keys(result.captions_per_network).length > 0) {
        setNetworkCaptions(result.captions_per_network as Record<string, string>);
      }
      if (result.first_comment) {
        setNetworkOptions((prev) => normalizeNetworkOptions({
          ...prev,
          instagram: { ...prev.instagram, firstComment: result.first_comment },
          facebook: { ...prev.facebook, firstComment: result.first_comment },
          linkedin: { ...prev.linkedin, firstComment: result.first_comment },
        }));
      }
      setAltText((result.alt_text || '').slice(0, 125));
      if (result.alt_text) setAltTexts(prev => ({ ...prev, 'media-0': result.alt_text.slice(0, 125) }));
      setAssistantGeneratedAt(generatedAt);
      setAiGeneratedEdited({});
      setHashtagSuggestions(suggestedTags.map((tag, index) => applySafety({ tag, group: index < 6 ? 'reach' : 'niche', source: 'ai_editorial', reason: 'Sugerida a partir da transcrição.' })));
      setAiMetadata(prev => ({
        ...(prev ?? {}),
        ...result,
        raw_transcription: transcription,
        transcription_segments: transcriptionSegments,
        upload_assistant: {
          status: 'done',
          generated_at: generatedAt,
          suggestions: {
            hashtags_suggested: suggestedTags,
            key_quotes: result.key_quotes ?? [],
            draft_title: result.draft_title,
            alt_text: result.alt_text,
          },
        },
        hashtag_assistant: { hashtags: suggestedTags.map((tag, index) => applySafety({ tag, group: index < 6 ? 'reach' : 'niche', source: 'ai_editorial', reason: 'Sugerida a partir da transcrição.' })), selectedTags: suggestedTags, generated_at: generatedAt },
        generated_fields: {
          caption: { generated_at: generatedAt, edited: false },
          hashtags: { generated_at: generatedAt, edited: false },
          firstComment: { generated_at: generatedAt, edited: false },
          altText: { generated_at: generatedAt, edited: false },
        },
      }));
      setAiAssistantStatus('done');
      await refreshAiCredits();
      toast.success('Assistente de IA aplicado', { description: 'A legenda e os campos editoriais foram preenchidos.' });
    } catch (error) {
      console.error('[ManualCreate] AI assistant error:', error);
      const message = error instanceof Error ? error.message : 'A IA está indisponível. Podes preencher manualmente ou tentar de novo.';
      setAiAssistantStatus('error');
      setAiAssistantError(message);
      setAiAssistantRetries(prev => prev + 1);
      toast.error(message);
    }
  }, [aiPreferences, assistantBlockedMessage, mediaFiles, rawTranscription, refreshAiCredits, uploadAssistantMedia, user, useSeparateCaptions]);

  const handleRewriteCaption = useCallback(async (tone: CaptionRewriteTone) => {
    const activeNetwork = useSeparateCaptions
      ? captionEditorRef.current?.getActiveNetwork() ?? selectedNetworks[0]
      : selectedNetworks[0];
    const text = useSeparateCaptions && activeNetwork
      ? networkCaptions[activeNetwork] || caption
      : caption;

    if (!text.trim() || text.trim().length < 10) {
      toast.error('Escreve uma legenda com pelo menos 10 caracteres antes de reescrever.');
      return;
    }

    try {
      setRewriteLoading(tone as ToneAction);
      const tonePrompts: Record<string, string> = {
        direct: 'Reescreve a legenda num tom mais direto e objetivo. Remove floreados. Mantém factos e CTAs.',
        emotional: 'Reescreve a legenda com um tom mais emocional e pessoal. Usa narrativa. Mantém factos.',
        technical: 'Reescreve a legenda num tom mais técnico e preciso. Usa terminologia da área. Mantém factos.',
        shorter: 'Reescreve a legenda de forma mais curta, mantendo a mensagem essencial. Objetivo: reduzir 40%.',
        longer: 'Expande a legenda com mais contexto e detalhe, mantendo o tom original. Objetivo: aumentar 50%.',
        linkedin: 'Adapta a legenda ao estilo LinkedIn: parágrafos curtos, storytelling profissional, quebra de linha após a primeira frase de gancho.',
        instagram: 'Adapta a legenda ao estilo Instagram: emojis pontuais, quebra visual, primeira linha que prende atenção.',
      };
      const rewritten = await aiService.generateText({
        model: 'fast',
        feature: 'caption_rewrite_tone',
        creditCostOverride: 1,
        systemPrompt: 'És um editor sénior de redes sociais. Reescreves em português de Portugal. Não inventes factos. Mantém URLs, menções e CTAs quando fizer sentido. Devolve apenas a legenda final.',
        prompt: `Rede alvo: ${activeNetwork || 'geral'}\n${rawTranscription ? `Contexto da transcrição:\n${rawTranscription}\n\n` : ''}Instrução: ${tonePrompts[tone] || tonePrompts.direct}\n\nLegenda atual:\n${text}`,
      });
      const nextText = String(rewritten || '').trim();
      if (!nextText) throw new Error('A IA não devolveu uma legenda válida.');
      setRewriteHistory(prev => [{ network: useSeparateCaptions ? activeNetwork : undefined, text }, ...prev].slice(0, 5));
      if (useSeparateCaptions && activeNetwork) setNetworkCaptions(prev => ({ ...prev, [activeNetwork]: nextText }));
      else setCaption(nextText);
      setAiMetadata(prev => ({ ...(prev ?? {}), rewrites: [...((prev as EditorialAssistantResult | null)?.rewrites ?? []), { network: activeNetwork, tone, created_at: new Date().toISOString(), source: 'caption_rewriter' }] }));
      await refreshAiCredits();
      toast.success('Legenda ajustada. Ctrl+Z para reverter.');
    } catch (error) {
      console.error('[ManualCreate] caption rewrite error:', error);
      toast.error(error instanceof Error ? error.message : 'Não foi possível reescrever a legenda.');
    } finally {
      setRewriteLoading(null);
    }
  }, [caption, networkCaptions, rawTranscription, refreshAiCredits, selectedNetworks, useSeparateCaptions]);

  const handleApplyRewrite = useCallback(() => {
    if (!rewritePreview?.rewrittenText.trim()) return;
    const metadata: CaptionRewriteMetadata = {
      network: rewritePreview.network,
      tone: rewritePreview.tone,
      created_at: new Date().toISOString(),
      source: 'caption_rewriter',
    };

    if (useSeparateCaptions && rewritePreview.network) {
      setRewriteHistory(prev => [{ network: rewritePreview.network, text: rewritePreview.originalText }, ...prev].slice(0, 5));
      setNetworkCaptions(prev => ({ ...prev, [rewritePreview.network!]: rewritePreview.rewrittenText }));
    } else {
      setRewriteHistory(prev => [{ text: rewritePreview.originalText }, ...prev].slice(0, 5));
      setCaption(rewritePreview.rewrittenText);
    }

    setAiMetadata(prev => ({
      ...(prev ?? {}),
      rewrites: [...((prev as EditorialAssistantResult | null)?.rewrites ?? []), metadata],
    }));
    setRewritePreview(null);
    toast.success('Legenda ajustada. Ctrl+Z para reverter.');
  }, [rewritePreview, useSeparateCaptions]);

  const handleRevertRewrite = useCallback(() => {
    const [last, ...rest] = rewriteHistory;
    if (!last) return;
    if (last.network) setNetworkCaptions(prev => ({ ...prev, [last.network!]: last.text }));
    else setCaption(last.text);
    setRewriteHistory(rest);
    toast.success('Legenda revertida.');
  }, [rewriteHistory]);

  const handleApplyAiCaption = useCallback((nextCaption: string) => {
    const activeNetwork = useSeparateCaptions ? captionEditorRef.current?.getActiveNetwork() ?? selectedNetworks[0] : undefined;
    const previousText = activeNetwork ? (networkCaptions[activeNetwork] || caption) : caption;

    setRewriteHistory(prev => [{ network: activeNetwork, text: previousText }, ...prev].slice(0, 5));
    if (activeNetwork) setNetworkCaptions(prev => ({ ...prev, [activeNetwork]: nextCaption }));
    else setCaption(nextCaption);
    toast.success('Legenda gerada com IA.');
  }, [caption, networkCaptions, selectedNetworks, useSeparateCaptions]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z' && rewriteHistory.length > 0) {
        event.preventDefault();
        handleRevertRewrite();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRevertRewrite, rewriteHistory.length]);

  const toggleHashtag = useCallback((tag: string) => {
    const normalized = normalizeSuggestedHashtag(tag);
    const applyToText = (text: string) => {
      const existing = getHashtagsFromText(text).map(item => item.toLowerCase());
      if (existing.includes(normalized.toLowerCase())) {
        return text.replace(new RegExp(`\\s*${normalized.replace('#', '#')}(?=\\s|$)`, 'giu'), '').trim();
      }
      return `${text.trim()}${text.trim() ? ' ' : ''}${normalized}`;
    };
    const activeNetwork = useSeparateCaptions ? captionEditorRef.current?.getActiveNetwork() : undefined;
    if (useSeparateCaptions && activeNetwork) {
      setNetworkCaptions(prev => ({ ...prev, [activeNetwork]: applyToText(prev[activeNetwork] || caption) }));
    } else {
      setCaption(prev => applyToText(prev));
    }
    setAiGeneratedEdited(prev => ({ ...prev, hashtags: true }));
  }, [caption, useSeparateCaptions]);

  const regenerateHashtags = useCallback(async () => {
    const activeNetwork = useSeparateCaptions ? captionEditorRef.current?.getActiveNetwork() ?? selectedNetworks[0] : selectedNetworks[0];
    try {
      setHashtagsLoading(true);
      const result = await aiService.generateHashtags({ caption, transcription: rawTranscription || undefined, networks: selectedNetworks, brandHashtags: aiPreferences.brand_hashtags, creditCostOverride: 1 });
      const next = (result.hashtags ?? []).map(applySafety).filter(item => item.tag);
      setHashtagSuggestions(next);
      setAiMetadata(prev => ({ ...(prev ?? {}), hashtag_assistant: { hashtags: next, selectedTags: result.selectedTags ?? [], generated_at: result.generated_at ?? new Date().toISOString() } }));
      await refreshAiCredits();
      toast.success(`Hashtags atualizadas para ${activeNetwork || 'a publicação'}.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível gerar hashtags.');
    } finally {
      setHashtagsLoading(false);
    }
  }, [aiPreferences.brand_hashtags, caption, rawTranscription, refreshAiCredits, selectedNetworks, useSeparateCaptions]);

  const handleSuggestInsightQuestion = useCallback(async () => {
    if (!activeInsight) return;
    try {
      setInsightQuestionLoading(true);
      const result = await aiService.generateInsightQuestions({ caption, transcription: rawTranscription || undefined, finding: activeInsight.finding });
      const questions = (result.questions || []).map(String).filter(Boolean).slice(0, 3);
      if (!questions.length) throw new Error('A IA não devolveu perguntas válidas.');
      setInsightQuestions(questions);
      await refreshAiCredits();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível sugerir perguntas.');
    } finally {
      setInsightQuestionLoading(false);
    }
  }, [activeInsight, caption, rawTranscription, refreshAiCredits]);

  const handleDismissInsight = useCallback(async () => {
    if (!activeInsight) return;
    const { error } = await supabase.rpc('update_account_insight_visibility' as any, { _insight_id: activeInsight.id, _action: 'dismiss' });
    if (error) {
      toast.error('Não foi possível dispensar este insight.');
      return;
    }
    setInsightDismissedThisSession(true);
    setActiveInsight(null);
    toast.success('Insight dispensado.');
  }, [activeInsight]);

  const handleMuteInsight = useCallback(async () => {
    if (!activeInsight) return;
    const muted = Array.from(new Set([...(aiPreferences.muted_insight_types ?? []), activeInsight.insight_type]));
    const { error } = await supabase.rpc('update_account_insight_visibility' as any, { _insight_id: activeInsight.id, _action: 'mute' });
    if (error) {
      toast.error('Não foi possível silenciar este tipo de insight.');
      return;
    }
    try { await saveAiPreferences({ muted_insight_types: muted }); }
    catch { toast.error('Não foi possível confirmar as preferências. Recarrega as definições de IA antes de tentar de novo.'); return; }
    setInsightDismissedThisSession(true);
    setActiveInsight(null);
    toast.success('Tipo de insight silenciado.');
  }, [activeInsight, aiPreferences.muted_insight_types, saveAiPreferences]);

  const applyInsightQuestion = useCallback((question: string) => {
    const clean = question.trim();
    if (!clean) return;
    setCaption(prev => `${clean}\n\n${prev}`.trim());
    setInsightQuestions([]);
    setInsightDismissedThisSession(true);
    toast.success('Pergunta inserida no início da legenda.');
  }, []);

  const generateAltTextForMedia = useCallback(async (index: number) => {
    const file = mediaFiles[index];
    if (!file) return;
    const key = `media-${index}`;
    try {
      setAltTextLoadingKey(key);
      const sourceFile = file.type.startsWith('video/') ? await extractVideoFrame(file) : file;
      const imageUrl = await toDataUrl(sourceFile);
      const generated = await aiService.analyzeImage(imageUrl, 'Descreve objetivamente o que vês nesta imagem para acessibilidade (alt text). Máximo 125 caracteres. Em PT-PT. Sem introduções tipo "Esta imagem mostra". Direto ao conteúdo.');
      const next = generated.slice(0, 125);
      setAltTexts(prev => ({ ...prev, [key]: next }));
      if (index === 0) setAltText(next);
      setAiMetadata(prev => ({ ...(prev ?? {}), alt_text: index === 0 ? next : prev?.alt_text || '', alt_texts: { ...(prev?.alt_texts ?? {}), [key]: next }, generated_fields: { ...(prev?.generated_fields ?? {}), [`altText.${key}`]: { generated_at: new Date().toISOString(), edited: false } } }));
      await refreshAiCredits();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível gerar alt text.');
    } finally {
      setAltTextLoadingKey(null);
    }
  }, [mediaFiles, refreshAiCredits]);

  useEffect(() => {
    if (!aiPreferences.auto_alt_text || mediaFiles.length === 0) return;
    const signature = getMediaSignature(mediaFiles);
    if (!signature || autoAltTextSignatureRef.current === signature) return;
    autoAltTextSignatureRef.current = signature;

    mediaFiles.forEach((file, index) => {
      const key = `media-${index}`;
      if ((file.type.startsWith('image/') || file.type.startsWith('video/')) && !altTexts[key]) {
        void generateAltTextForMedia(index);
      }
    });
  }, [aiPreferences.auto_alt_text, altTexts, generateAltTextForMedia, mediaFiles]);

  useEffect(() => {
    if (aiMetadata?.upload_assistant?.status !== 'transcribed') return;
    if (!rawTranscription || aiAssistantStatus !== 'generating') return;
    void handleAiTranscribe();
  }, [aiAssistantStatus, aiMetadata?.upload_assistant?.status, handleAiTranscribe, rawTranscription]);

  const hasUsableTranscription = useCallback(() => rawTranscription.trim().length >= 40, [rawTranscription]);

  const handleGenerateSrt = useCallback(() => {
    const segments = aiMetadata?.transcription_segments ?? [];
    if (!segments.length) {
      toast.error(rawTranscription.trim() ? 'A transcrição atual não tem timestamps. Volta a transcrever o vídeo com o assistente para gerar SRT.' : 'Gera primeiro a transcrição do vídeo com o assistente.');
      return;
    }
    setVideoToolsLoadingAction('srt');
    const srt = segments.map((segment, index) => `${index + 1}\n${formatSrtTime(segment.start)} --> ${formatSrtTime(segment.end)}\n${segment.text.trim()}\n`).join('\n');
    const url = URL.createObjectURL(new Blob([srt], { type: 'text/plain;charset=utf-8' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = 'legendas.srt';
    link.click();
    URL.revokeObjectURL(url);
    setVideoToolsLoadingAction(null);
  }, [aiMetadata?.transcription_segments, rawTranscription]);

  const handleGenerateChapters = useCallback(async () => {
    if (!hasUsableTranscription()) {
      toast.error('Gera primeiro a transcrição do vídeo com o assistente.');
      return;
    }
    if (assistantVideoDuration !== null && assistantVideoDuration < 120) {
      toast.error('Os capítulos só fazem sentido para vídeos com mais de 2 minutos.');
      return;
    }
    try {
      setVideoToolsLoadingAction('chapters');
      const result = await aiService.generateVideoChapters({ transcription: rawTranscription, segments: aiMetadata?.transcription_segments });
      const chapters = (result.chapters ?? []).filter(item => item.time && item.title);
      if (!chapters.length) throw new Error('A IA não devolveu capítulos válidos.');
      setVideoToolsReview({ type: 'chapters', items: chapters });
      setAiMetadata(prev => ({ ...(prev ?? {}), video_tools: { ...(prev?.video_tools ?? {}), chapters } }));
      await refreshAiCredits();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível gerar capítulos.');
    } finally {
      setVideoToolsLoadingAction(null);
    }
  }, [aiMetadata?.transcription_segments, assistantVideoDuration, hasUsableTranscription, rawTranscription, refreshAiCredits]);

  const handleExtractQuotes = useCallback(async () => {
    if (!hasUsableTranscription()) {
      toast.error('Gera primeiro a transcrição do vídeo com o assistente.');
      return;
    }
    try {
      setVideoToolsLoadingAction('quotes');
      const result = await aiService.extractVideoQuotes({ transcription: rawTranscription, segments: aiMetadata?.transcription_segments });
      const quotes = (result.quotes ?? []).filter(item => item.time && item.text);
      if (!quotes.length) throw new Error('A IA não devolveu frases válidas.');
      setVideoToolsReview({ type: 'quotes', items: quotes });
      setAiMetadata(prev => ({ ...(prev ?? {}), video_tools: { ...(prev?.video_tools ?? {}), quotes } }));
      await refreshAiCredits();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Não foi possível extrair frases.');
    } finally {
      setVideoToolsLoadingAction(null);
    }
  }, [aiMetadata?.transcription_segments, hasUsableTranscription, rawTranscription, refreshAiCredits]);

  const copyVideoToolsReview = useCallback(async () => {
    if (!videoToolsReview) return;
    const text = videoToolsReview.type === 'chapters'
      ? videoToolsReview.items.map(item => `${item.time} ${item.title}`).join('\n')
      : videoToolsReview.items.map(item => `${item.time} — ${item.text}`).join('\n');
    await navigator.clipboard.writeText(text);
    toast.success(videoToolsReview.type === 'chapters' ? 'Capítulos copiados.' : 'Frases copiadas.');
    setVideoToolsReview(null);
  }, [videoToolsReview]);

  // Render preview delegated to extracted helper (Phase 4)
  const renderPreview = useCallback(
    (format: PostFormat) => renderFormatPreview(format, { caption, networkCaptions, useSeparateCaptions, mediaFiles, mediaPreviewUrls, mediaItems, networkOptions }),
    [caption, networkCaptions, useSeparateCaptions, mediaFiles, mediaPreviewUrls, mediaItems, networkOptions],
  );

  const [mobilePreviewState, setMobilePreviewState] = useState<'closed' | 'peek' | 'expanded'>('closed');
  const [previewHasUpdates, setPreviewHasUpdates] = useState(false);
  const previewSignatureRef = useRef<string | null>(null);
  const mobilePreviewOpen = mobilePreviewState !== 'closed';
  const activePreviewFormat = (activePreviewTab || selectedFormats[0]) as PostFormat | undefined;
  const activePreviewLabel = activePreviewFormat ? `${getNetworkFromFormat(activePreviewFormat)} · ${getFormatConfig(activePreviewFormat)?.label ?? 'Formato'}` : 'Pré-visualização';
  const activePreviewCaption = activePreviewFormat ? (useSeparateCaptions ? networkCaptions[getNetworkFromFormat(activePreviewFormat)] || caption : caption) : caption;
  const mobilePreviewSummary = selectedFormats.length > 0
    ? `${mediaFiles.length} ${mediaFiles.length === 1 ? 'ficheiro' : 'ficheiros'} · ${activePreviewCaption.length} caracteres · ${!scheduleAsap && scheduledDate ? `Agendado ${time}` : 'Imediato'}`
    : 'Seleciona uma rede para pré-visualizar.';

  useEffect(() => {
    const signature = JSON.stringify({ caption, networkCaptions, networkOptions, selectedFormats, media: getMediaSignature(mediaFiles), scheduledDate: scheduledDate?.toISOString(), scheduleAsap, time });
    if (previewSignatureRef.current === null) {
      previewSignatureRef.current = signature;
      return;
    }
    if (mobilePreviewOpen || signature === previewSignatureRef.current) return;
    setPreviewHasUpdates(true);
  }, [caption, networkCaptions, networkOptions, selectedFormats, mediaFiles, scheduledDate, scheduleAsap, time, mobilePreviewOpen]);

  const openMobilePreview = (state: 'peek' | 'expanded' = 'expanded') => {
    setMobilePreviewState(state);
    setPreviewHasUpdates(false);
  };

  return (
      <div
        className="mx-auto w-full max-w-[1600px] space-y-2 sm:space-y-4 px-3 sm:px-6 lg:px-8 bg-gradient-to-br from-background to-background-secondary"
        style={{ paddingBottom: 'calc(var(--sticky-bar-height, 96px) + 16px)' }}
      >
      {/* Header */}
      <div className="flex items-center justify-between py-1 sm:py-2 gap-2">
        <Button 
          variant="ghost" 
          size="sm" 
          onClick={() => navigate('/?tab=create')}
          className="gap-1.5 px-2 -ml-1 sm:ml-0 h-8 sm:h-9"
          aria-label="Voltar à página anterior"
        >
          <ArrowLeft className="h-4 w-4" />
          <span className="hidden sm:inline">Voltar</span>
        </Button>
        <CompactModeBadge mode="manual" onChangeMode={() => navigate('/?tab=create')} />
      </div>
      <MarcaDoRascunho carregado={rascunhoCarregado} />

      <RecoveryBanner
        isRecovering={isRecovering}
        recoveredPostId={recoveredPostId}
        mediaFiles={mediaFiles}
        mediaPreviewUrls={mediaPreviewUrls}
        setRecoveredPostId={setRecoveredPostId}
        setMediaPreviewUrls={setMediaPreviewUrls}
        setMediaFiles={setMediaFiles}
        setMediaSources={setMediaSources}
        setMediaAspectRatios={setMediaAspectRatios}
        setCaption={setCaption}
        setSelectedFormats={setSelectedFormats}
        setNetworkCaptions={setNetworkCaptions}
        setUseSeparateCaptions={setUseSeparateCaptions}
      />

      <QuotaWarningBanner
        selectedNetworks={selectedNetworks}
        isUnlimited={isUnlimited}
        instagram={instagram}
        linkedin={linkedin}
      />

      {/* Global progress bar (5 bolas) — Prompt 2/4 */}
      <div className="sm:px-0">
        <GlobalProgressBar
          steps={[
            { number: 1, label: 'Onde publicar' },
            { number: 2, label: 'Média' },
            { number: 3, label: 'Legenda' },
            { number: 4, label: 'Opções por rede' },
            { number: 5, label: 'Agendamento' },
          ]}
          currentStep={currentStep}
          visitedSteps={visitedSteps}
          completedSteps={[
            ...(selectedFormats.length > 0 ? [1] : []),
            ...(mediaFiles.length >= minMediaRequired ? [2] : []),
            ...((caption?.trim().length ?? 0) > 0 ? [3] : []),
          ]}
          onStepClick={goToStep}
        />
      </div>

      {/* Mobile Preview - Hidden by default, moved to bottom */}

      <div className="manual-create-grid">
        {/* Left - Form. A largura máxima é controlada pela coluna do grid;
            blocos de texto internos limitam-se a si próprios quando preciso. */}
        <div className="space-y-6 min-w-0">

          {/* Step 1: Network & Format Selection */}
          <div className="relative">
            <NetworkFormatSelector
              selectedFormats={selectedFormats}
              onFormatsChange={setSelectedFormats}
              state={networksState}
              stepNumber={1}
              onActivate={() => activate('networks')}
              onEdit={() => activate('networks')}
            />

            {/* Step 1 Navigation */}
            {currentStep === 1 && selectedFormats.length > 0 && networksState === 'active' && (
              <div className="mt-4 flex justify-end">
                <Button
                  variant="default"
                  onClick={() => {
                    // `activate('media')` é tratado pelo useEffect que observa
                    // `currentStep` (e também pelo guided flow). Evitar dupla
                    // activação que pode contribuir para race conditions.
                    nextStep();
                  }}
                  className="h-10"
                >
                  Seguinte
                  <ChevronRight className="h-4 w-4 ml-1" />
                </Button>
              </div>
            )}
          </div>

          {/* Step 2: Media Upload - Progressive Disclosure */}
          <Step2MediaCard
            visible={showStep2}
            mediaFiles={mediaFiles}
            mediaPreviewUrls={mediaPreviewUrls}
            mediaSources={mediaSources}
            mediaAspectRatios={mediaAspectRatios}
            altText={altText}
            altTexts={altTexts}
            altTextGeneratedAt={assistantGeneratedAt}
            altTextEdited={aiGeneratedEdited.altText}
            mediaRequirements={mediaRequirements}
            selectedFormats={selectedFormats}
            setMediaFiles={setMediaFiles}
            setMediaPreviewUrls={setMediaPreviewUrls}
            setMediaSources={setMediaSources}
            onAltTextChange={(value) => {
              setAltText(value);
              setAltTexts(prev => ({ ...prev, 'media-0': value }));
              setAiGeneratedEdited(prev => ({ ...prev, altText: true }));
              setAiMetadata(prev => ({ ...(prev ?? {}), generated_fields: { ...(prev?.generated_fields ?? {}), altText: { ...(prev?.generated_fields?.altText ?? {}), edited: true } } }));
            }}
            onMediaAltTextChange={(key, value) => {
              setAltTexts(prev => ({ ...prev, [key]: value }));
              if (key === 'media-0') setAltText(value);
              setAiGeneratedEdited(prev => ({ ...prev, [`altText.${key}`]: true }));
              setAiMetadata(prev => ({ ...(prev ?? {}), alt_texts: { ...(prev?.alt_texts ?? {}), [key]: value }, generated_fields: { ...(prev?.generated_fields ?? {}), [`altText.${key}`]: { ...(prev?.generated_fields?.[`altText.${key}`] ?? {}), edited: true } } }));
            }}
            onGenerateAltText={generateAltTextForMedia}
            altTextLoadingKey={altTextLoadingKey}
            videoToolsLoadingAction={videoToolsLoadingAction}
            onGenerateSrt={handleGenerateSrt}
            onGenerateChapters={handleGenerateChapters}
            onExtractQuotes={handleExtractQuotes}
            removeMedia={removeMedia}
            moveMedia={moveMedia}
            isUploading={isUploading}
            uploadProgress={uploadProgress}
            handleMediaUpload={handleMediaUpload}
            getAcceptTypes={getAcceptTypes}
            sensors={sensors}
            activeId={activeId}
            handleDragStart={handleDragStart}
            handleDragEnd={handleDragEnd}
            handleDragCancel={handleDragCancel}
            lastSaved={lastSaved}
            isAutoSaving={isAutoSaving}
            hasUnsavedChanges={hasUnsavedChanges}
            saving={saving}
            submitting={submitting}
            publishing={publishing}
            mediaSectionRef={mediaSectionRef}
            onPreviousStep={previousStep}
            onNextStep={nextStep}
            state={mediaState}
            onActivate={() => activate('media')}
            onEdit={() => activate('media')}
            stepNumber={2}
          />

          {/* Step 3: Caption & Scheduling - Progressive Disclosure */}
          <div className={cn(
            "overflow-hidden space-y-6 transition-all duration-manual-expand ease-out",
            showStep3 ? "manual-enter opacity-100" : "opacity-0 max-h-0"
          )}>
            <AiUploadAssistantCard
              visible={showAiUploadAssistant || aiAssistantStatus === 'transcribing' || aiAssistantStatus === 'generating' || aiAssistantStatus === 'done'}
              status={assistantBlockedMessage && aiAssistantStatus === 'idle' ? 'blocked' : aiAssistantStatus}
              creditsRemaining={aiCredits.credits_remaining}
              creditCost={AI_CREDIT_COSTS.full_assistant_flow}
              errorMessage={aiAssistantError || assistantBlockedMessage}
              retryCount={aiAssistantRetries}
              transcription={rawTranscription}
              onDismiss={() => {
                setAiAssistantDismissed(true);
                setAiAssistantStatus('idle');
                setAiMetadata(prev => ({ ...(prev ?? {}), upload_assistant: { ...(prev?.upload_assistant ?? {}), status: 'dismissed' } }));
              }}
              onTranscribe={handleAiTranscribe}
              onRetry={handleAiTranscribe}
            />

            <div className="mx-auto w-full max-w-3xl">
            <Step3CaptionCard
              ref={captionEditorRef}
              caption={caption}
              onCaptionChange={(value) => {
                setCaption(value);
                setAiGeneratedEdited(prev => ({ ...prev, caption: true }));
                setAiMetadata(prev => ({ ...(prev ?? {}), generated_fields: { ...(prev?.generated_fields ?? {}), caption: { ...(prev?.generated_fields?.caption ?? {}), edited: true } } }));
              }}
              networkCaptions={networkCaptions}
              onNetworkCaptionChange={(network, value) => {
                setNetworkCaptions(prev => ({ ...prev, [network]: value }));
                setAiGeneratedEdited(prev => ({ ...prev, [`caption.${network}`]: true }));
                setAiMetadata(prev => ({ ...(prev ?? {}), generated_fields: { ...(prev?.generated_fields ?? {}), [`caption.${network}`]: { ...(prev?.generated_fields?.[`caption.${network}`] ?? {}), edited: true } } }));
              }}
              selectedNetworks={selectedNetworks}
              useSeparateCaptions={useSeparateCaptions}
              onToggleSeparate={setUseSeparateCaptions}
              captionLength={captionLength}
              maxLength={maxLength}
              disabled={saving || submitting || publishing}
              onOpenSavedCaptions={() => setSavedCaptionsOpen(true)}
              onOpenAIDialog={() => setAiDialogOpen(true)}
              onRewriteCaption={handleRewriteCaption}
              onRevertRewrite={handleRevertRewrite}
              canRevertRewrite={rewriteHistory.length > 0}
              rewriteLoading={rewriteLoading}
              generatedAt={assistantGeneratedAt}
              generatedEdited={aiGeneratedEdited.caption}
              insightBanner={(
                <div className="space-y-2">
                  <EditorialInsightBanner
                    insight={activeInsight}
                    visible={!!activeInsight && aiPreferences.insights_enabled && classifiedPostCount >= 30 && !insightDismissedThisSession}
                    onAccept={handleSuggestInsightQuestion}
                    onDismiss={handleDismissInsight}
                    onMute={handleMuteInsight}
                    onViewAll={() => navigate('/insights')}
                  />
                  {insightQuestionLoading && <p className="text-xs text-muted-foreground">A gerar perguntas...</p>}
                  {insightQuestions.length > 0 && (
                    <div className="flex flex-col gap-1.5 rounded-md border border-border bg-muted/30 p-2">
                      {insightQuestions.map((question) => (
                        <Button key={question} type="button" variant="ghost" size="sm" className="h-auto justify-start whitespace-normal text-left" onClick={() => applyInsightQuestion(question)}>
                          {question}
                        </Button>
                      ))}
                    </div>
                  )}
                </div>
              )}
            />
            </div>

            <HashtagSuggestions
              hashtags={hashtagSuggestions}
              selectedTags={getHashtagsFromText(useSeparateCaptions ? networkCaptions[captionEditorRef.current?.getActiveNetwork() ?? selectedNetworks[0]] || caption : caption)}
              activeNetwork={captionEditorRef.current?.getActiveNetwork() ?? selectedNetworks[0] ?? 'instagram'}
              onToggleTag={toggleHashtag}
              onRegenerate={regenerateHashtags}
              regenerating={hashtagsLoading}
            />

            <NetworkOptionsCard
              ref={networkOptionsRef}
              selectedNetworks={selectedNetworks}
              selectedFormats={selectedFormats}
              networkOptions={networkOptions}
              onNetworkOptionsChange={(next) => {
                setNetworkOptions(normalizeNetworkOptions(next));
                setAiGeneratedEdited(prev => ({ ...prev, 'instagram.firstComment': true, 'linkedin.firstComment': true, 'facebook.firstComment': true }));
                setAiMetadata(prev => ({ ...(prev ?? {}), generated_fields: { ...(prev?.generated_fields ?? {}), firstComment: { ...(prev?.generated_fields?.firstComment ?? {}), edited: true } } }));
              }}
              caption={caption}
              onCaptionChange={setCaption}
              networkCaptions={networkCaptions}
              onNetworkCaptionChange={(network, value) => {
                setNetworkCaptions(prev => ({ ...prev, [network]: value }));
              }}
              useSeparateCaptions={useSeparateCaptions}
              mediaPreviewUrls={mediaPreviewUrls}
              disabled={saving || submitting || publishing}
              generatedAt={assistantGeneratedAt}
              generatedEdited={aiGeneratedEdited}
              state={optionsState}
              stepNumber={4}
              onActivate={() => activate('network-options')}
              onEdit={() => activate('network-options')}
            />

            <div className="mx-auto w-full max-w-3xl">
            <Step3ScheduleCard
              scheduleAsap={scheduleAsap}
              onScheduleAsapChange={setScheduleAsap}
              scheduledDate={scheduledDate}
              onScheduledDateChange={setScheduledDate}
              time={time}
              onTimeChange={setTime}
              storyLinkMode={selectedFormats.includes('instagram_story_link')}
              state={scheduleState}
              stepNumber={5}
              onActivate={() => activate('schedule')}
              onEdit={() => activate('schedule')}
            />
            </div>

            {/* Acções primárias movidas para a barra fixa global
                (renderizada como `fixedBottom` mais abaixo, fora do grid). */}
          </div>
        </div>
        {/* /coluna esquerda */}

        {/* Right - Preview - HIDDEN on mobile.
            DEVE ser sibling directo do `.manual-create-grid` para ocupar a
            2ª coluna e activar `lg:sticky`. Se for filho da coluna esquerda,
            renderiza por baixo do formulário e a 2ª coluna fica vazia. */}
        <PreviewPanel
          variant="desktop"
          selectedFormats={selectedFormats}
          activePreviewTab={activePreviewTab}
          onActivePreviewTabChange={setActivePreviewTab}
          scheduledDate={scheduledDate}
          scheduleAsap={scheduleAsap}
          time={time}
          renderPreview={renderPreview}
          getNetworkIcon={getNetworkIcon}
          caption={caption}
          networkCaptions={networkCaptions}
          useSeparateCaptions={useSeparateCaptions}
          mediaCount={mediaFiles.length}
          lastSaved={lastSaved}
          isAutoSaving={isAutoSaving}
          hasUnsavedChanges={hasUnsavedChanges}
        />
      </div>
      {/* /manual-create-grid */}


      {/* Barra fixa global de acções — Prompt 3/4 */}
      <PublishActionsCard
        fixedBottom
        completedSteps={completedSections}
        totalSteps={5}
        hasErrors={selectedFormats.length > 0 && !smartValidation.canPublish}
        onShowValidationIssues={() => setValidationSheetOpen(true)}
        guidedEnabled={guided.enabled}
        onToggleGuided={guided.toggle}
        saving={saving}
        submitting={submitting}
        publishing={publishing}
        isUploading={isUploading}
        uploadProgress={uploadProgress}
        selectedFormats={selectedFormats}
        smartValidation={smartValidation}
        mediaFiles={mediaFiles}
        scheduleAsap={scheduleAsap}
        scheduledDate={scheduledDate}
        onPublish={handlePublishWithValidation}
        onSaveDraft={handleSaveDraft}
        onOpenDrafts={() => setDraftsDialogOpen(true)}
        onViewCalendar={() => navigate('/calendar')}
        onSubmitForApproval={handleSubmitWithValidation}
      />

      {/* Nota: `MobileStickyActionBar` removido — substituído pela
          `PublishActionsCard fixedBottom` (Prompt 4). */}


      <ValidationSidebar
        validation={smartValidation}
        mediaFiles={mediaFiles}
        mobileOpen={validationSheetOpen}
        onMobileOpenChange={setValidationSheetOpen}
      />

      <Button
        type="button"
        size="icon"
        className="fixed right-4 z-40 h-12 w-12 rounded-full bg-primary text-primary-foreground shadow-lg hover:bg-primary/90 lg:hidden"
        style={{ bottom: 'calc(var(--sticky-bar-height, 96px) + 16px)' }}
        onClick={() => openMobilePreview('peek')}
        aria-label="Abrir pré-visualização"
      >
        <Eye className="h-5 w-5" />
        {previewHasUpdates && (
          <span className="absolute right-0 top-0 h-3 w-3 rounded-full bg-destructive ring-2 ring-background motion-safe:animate-pulse" aria-hidden="true" />
        )}
      </Button>

      {/* Mobile Preview Drawer */}
      <Drawer open={mobilePreviewOpen} onOpenChange={(open) => setMobilePreviewState(open ? mobilePreviewState === 'closed' ? 'peek' : mobilePreviewState : 'closed')}>
        <DrawerContent className={cn('transition-[height] duration-manual-expand ease-out', mobilePreviewState === 'expanded' ? 'h-[75vh]' : 'h-[180px]')}>
          <DrawerHeader className="border-b px-4 py-3 text-left">
            <div className="flex items-center justify-between gap-3">
              <DrawerTitle className="flex items-center gap-2 text-base">
                <Smartphone className="h-5 w-5" />
                {mobilePreviewState === 'expanded' ? 'Pré-visualização' : activePreviewLabel}
              </DrawerTitle>
              <Button type="button" variant="ghost" size="icon" className="h-11 w-11" onClick={() => setMobilePreviewState(mobilePreviewState === 'expanded' ? 'peek' : 'expanded')} aria-label={mobilePreviewState === 'expanded' ? 'Reduzir pré-visualização' : 'Expandir pré-visualização'}>
                <Maximize2 className="h-4 w-4" />
              </Button>
            </div>
          </DrawerHeader>
          <div className="overflow-y-auto p-4">
            {mobilePreviewOpen && mobilePreviewState === 'peek' && (
              <button type="button" className="w-full rounded-lg border bg-muted/30 p-3 text-left" onClick={() => openMobilePreview('expanded')}>
                <p className="text-sm font-medium text-foreground">{activePreviewLabel}</p>
                <p className="mt-1 text-xs text-muted-foreground">{mobilePreviewSummary}</p>
                <p className="mt-2 text-xs font-medium text-primary">Toca para expandir</p>
              </button>
            )}
            {mobilePreviewOpen && mobilePreviewState === 'expanded' && (
              <PreviewPanel
                variant="mobile"
                selectedFormats={selectedFormats}
                activePreviewTab={activePreviewTab}
                onActivePreviewTabChange={setActivePreviewTab}
                scheduledDate={scheduledDate}
                scheduleAsap={scheduleAsap}
                time={time}
                renderPreview={renderPreview}
                getNetworkIcon={getNetworkIcon}
                caption={caption}
                networkCaptions={networkCaptions}
                useSeparateCaptions={useSeparateCaptions}
                mediaCount={mediaFiles.length}
                lastSaved={lastSaved}
                isAutoSaving={isAutoSaving}
                hasUnsavedChanges={hasUnsavedChanges}
              />
            )}
          </div>
        </DrawerContent>
      </Drawer>

      <DevHelper />

      <ManualCreateModals
        draftsDialogOpen={draftsDialogOpen}
        setDraftsDialogOpen={setDraftsDialogOpen}
        onLoadDraft={handleLoadDraft}
        savedCaptionsOpen={savedCaptionsOpen}
        setSavedCaptionsOpen={setSavedCaptionsOpen}
        caption={useSeparateCaptions ? networkCaptions[captionEditorRef.current?.getActiveNetwork() ?? selectedNetworks[0]] || caption : caption}
        onSelectSavedCaption={setCaption}
        onApplyAiCaption={handleApplyAiCaption}
        aiDialogOpen={aiDialogOpen}
        setAiDialogOpen={setAiDialogOpen}
        compressionModalProps={compression.modalProps}
        onCancelCompression={handleCancelCompression}
        onConfirmCompression={handleConfirmCompression}
        onConfirmAndPublish={handleConfirmAndPublish}
        mediaFilesCount={mediaFiles.length}
        videoValidationModalOpen={videoValidationModalOpen}
        setVideoValidationModalOpen={setVideoValidationModalOpen}
        videoValidationIssues={videoValidationIssues}
        onVideoValidationContinue={handleVideoValidationContinue}
        onVideoValidationCancel={handleVideoValidationCancel}
        publishing={publishing}
        publishProgress={publishProgress}
        onResetProgress={resetProgress}
        setIsCancellingPublish={setIsCancellingPublish}
        onCreateNew={handleCreateNew}
        onViewCalendar={handleViewCalendar}
        mediaFiles={mediaFiles}
        onCancelPublishing={handleCancelPublishing}
        isCancellingPublish={isCancellingPublish}
        duplicateWarning={duplicateWarning}
        onClearDuplicate={() => {
          setDuplicateWarning(null);
          setPendingPublishParams(null);
        }}
        pendingPublishCaption={pendingPublishParams?.caption}
        onConfirmDuplicate={async () => {
          setDuplicateWarning(null);
          if (pendingPublishParams) {
            const result = await executePublish({ ...pendingPublishParams, skipDuplicateCheck: true });
            setPendingPublishParams(null);
            if (result === true) {
              await refreshQuota();
              await handlePublishComplete();
            }
          }
        }}
      />

      <CaptionRewritePreviewDialog
        open={!!rewritePreview}
        originalText={rewritePreview?.originalText ?? ''}
        rewrittenText={rewritePreview?.rewrittenText ?? ''}
        tone={rewritePreview?.tone ?? 'direct'}
        onRewrittenTextChange={(value) => setRewritePreview(prev => prev ? { ...prev, rewrittenText: value } : prev)}
        onApply={handleApplyRewrite}
        onKeepOriginal={() => setRewritePreview(null)}
      />

      <VideoToolsReviewDialog
        result={videoToolsReview}
        onOpenChange={(open) => { if (!open) setVideoToolsReview(null); }}
        onCopy={copyVideoToolsReview}
      />

      <KeyboardShortcutsDialog
        open={shortcutsDialogOpen}
        onOpenChange={setShortcutsDialogOpen}
      />
    </div>
  );
}
