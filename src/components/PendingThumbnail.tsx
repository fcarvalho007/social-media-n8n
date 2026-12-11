import { useEffect, useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { FileImage, ImagePlus, FileText, Calendar, Play, FileVideo, Files, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { format } from 'date-fns';
import { pt } from 'date-fns/locale';
import { inferMediaType, type MediaPreviewType } from '@/lib/mediaPreview';
import { extractVideoFrame } from '@/lib/media/videoFrameExtractor';

interface PendingThumbnailProps {
  id: string;
  type: 'story' | 'carousel' | 'post' | 'draft' | 'scheduled';
  thumbnail: string | null;
  mediaUrl?: string | null;
  mediaType: MediaPreviewType;
  hasPosterPreview?: boolean;
  mediaCount: number;
  caption: string | null;
  createdAt: string;
  scheduledDate?: string | null;
  route: string;
  onNavigate: (route: string) => void;
  onDelete?: () => void;
}

const getTypeLabel = (type: string) => {
  switch (type) {
    case 'story': return 'Story';
    case 'carousel': return 'Carrossel';
    case 'post': return 'Post';
    case 'draft': return 'Rascunho';
    case 'scheduled': return 'Agendado';
    default: return type;
  }
};

const getTypeBadgeColor = (type: string) => {
  switch (type) {
    case 'draft': return 'bg-warning-light text-warning border-warning/30';
    case 'scheduled': return 'bg-primary-light text-primary border-primary/30';
    default: return 'bg-accent text-accent-foreground border-primary/30';
  }
};

const getFallbackIcon = (type: string, mediaType: MediaPreviewType) => {
  if (mediaType === 'video') return FileVideo;
  if (mediaType === 'document') return FileText;
  if (type === 'story') return FileImage;
  if (type === 'carousel') return ImagePlus;
  if (type === 'scheduled') return Calendar;
  return FileText;
};

const getDateLabel = (type: string, createdAt: string, scheduledDate?: string | null) => {
  const date = type === 'scheduled' && scheduledDate ? new Date(scheduledDate) : new Date(createdAt);
  if (Number.isNaN(date.getTime())) return type === 'draft' ? 'Guardado' : 'Criado';

  const prefix = type === 'scheduled' ? 'Agendado' : type === 'draft' ? 'Guardado' : 'Criado';
  const pattern = type === 'scheduled' ? "dd/MM/yyyy, HH:mm" : 'dd/MM/yyyy';
  return `${prefix} ${format(date, pattern, { locale: pt })}`;
};

export function PendingThumbnail({
  id,
  type,
  thumbnail,
  mediaUrl,
  mediaType,
  hasPosterPreview,
  mediaCount,
  caption,
  createdAt,
  scheduledDate,
  route,
  onNavigate,
  onDelete,
}: PendingThumbnailProps) {
  const [imgError, setImgError] = useState(false);
  const [generatedPoster, setGeneratedPoster] = useState<string | null>(null);
  const visualSource = generatedPoster || thumbnail || mediaUrl;
  const capaDocumento = mediaType === 'document' && !!thumbnail && thumbnail !== mediaUrl && inferMediaType(thumbnail) !== 'document';
  const showVisualMedia = !!visualSource && !imgError && (mediaType !== 'document' || capaDocumento);
  const FallbackIcon = getFallbackIcon(type, mediaType);
  const dateLabel = getDateLabel(type, createdAt, scheduledDate);
  const captionPreview = caption?.trim() || 'Sem legenda';
  const vazio = !caption?.trim() && !visualSource;
  const mensagemPrevia = imgError ? 'Pré-visualização indisponível' : mediaType === 'document' ? 'Documento PDF' : vazio ? 'Rascunho vazio' : 'Sem imagem associada';
  const ajudaPrevia = imgError ? 'O conteúdo está guardado. Abre-o para verificar o ficheiro.' : mediaType === 'document' ? 'Abre o conteúdo para consultar o documento.' : vazio ? 'Sem legenda nem ficheiros. Pode ser apagado.' : 'Abre o conteúdo para rever o texto e os ficheiros.';

  useEffect(() => {
    setImgError(false);
    setGeneratedPoster(null);
    const origemVideo = mediaUrl || thumbnail;
    if (mediaType !== 'video' || hasPosterPreview || !origemVideo) return;

    let active = true;
    let objectUrl: string | null = null;

    extractVideoFrame(origemVideo)
      .then((frame) => {
        if (!active) return;
        objectUrl = URL.createObjectURL(frame);
        setGeneratedPoster(objectUrl);
      })
      .catch(() => {
        if (active) setGeneratedPoster(null);
      });

    return () => {
      active = false;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [hasPosterPreview, mediaType, thumbnail, mediaUrl]);

  return (
    <div className="group relative overflow-hidden rounded-lg border border-border bg-card transition-colors hover:border-primary/50">
      <button type="button" onClick={() => onNavigate(route)} className="absolute inset-0 rounded-lg focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring" aria-label={`Abrir ${getTypeLabel(type)}: ${captionPreview.split('\n')[0]}`} />
      <div className={`pointer-events-none relative overflow-hidden ${showVisualMedia ? 'aspect-square bg-muted' : 'min-h-44 bg-accent/40'}`}>
        {showVisualMedia ? (
          mediaType === 'video' && !hasPosterPreview && !generatedPoster ? (
            <video
              src={mediaUrl || visualSource}
              poster={visualSource !== mediaUrl ? visualSource || undefined : undefined}
              className="h-full w-full object-cover transition-transform group-hover:scale-105"
              preload="metadata"
              muted
              playsInline
              onError={() => setImgError(true)}
            />
          ) : (
            <img
              src={visualSource}
              alt="Pré-visualização do conteúdo"
              className="h-full w-full object-cover transition-transform group-hover:scale-105"
              onError={() => setImgError(true)}
            />
          )
        ) : (
          <div className="flex min-h-44 w-full flex-col items-center justify-center gap-2 px-4 pb-5 pt-14 text-center">
            <FallbackIcon className="size-6 text-primary" aria-hidden />
            <p className="text-sm font-semibold text-foreground">{mensagemPrevia}</p>
            <p className="max-w-56 text-xs leading-relaxed text-muted-foreground">{ajudaPrevia}</p>
            {imgError && <Button type="button" variant="outline" size="sm" className="pointer-events-auto min-h-11" aria-label="Recarregar pré-visualização" onClick={event=>{event.stopPropagation();setImgError(false);}}>Recarregar</Button>}
          </div>
        )}

        <Badge className={`absolute left-1.5 top-1.5 h-6 border px-2 py-0 text-xs font-semibold ${getTypeBadgeColor(type)}`}>
          {getTypeLabel(type)}
        </Badge>

        {onDelete && (
          <Button
            type="button"
            variant="secondary"
            size="icon"
            className="pointer-events-auto absolute right-1.5 top-1.5 z-10 size-11 shadow-sm"
            aria-label={`Eliminar ${getTypeLabel(type).toLowerCase()}`}
            title={`Eliminar ${getTypeLabel(type).toLowerCase()}`}
            onClick={(event) => {
              event.stopPropagation();
              onDelete();
            }}
            onKeyDown={(event) => event.stopPropagation()}
          >
            <Trash2 className="h-4 w-4 text-destructive" aria-hidden />
          </Button>
        )}

        {mediaType === 'video' && showVisualMedia && (
          <div className="absolute inset-0 flex items-center justify-center">
            <div className="flex h-8 w-8 items-center justify-center rounded-full bg-background/80 text-foreground shadow-sm">
              <Play className="h-4 w-4 fill-current" />
            </div>
          </div>
        )}

        {mediaCount > 1 && (
          <Badge variant="secondary" className="absolute bottom-1.5 right-1.5 h-5 gap-1 px-1.5 py-0 text-[10px]">
            <Files className="h-3 w-3" />
            {mediaCount}
          </Badge>
        )}
      </div>

      <div className="pointer-events-none relative flex flex-col gap-1 border-t border-border/60 p-3">
        <p className="line-clamp-2 min-h-[2.5rem] text-sm font-bold leading-5 text-foreground">{captionPreview.split('\n')[0]}</p>
        <p className="truncate text-[11px] font-medium text-muted-foreground">{dateLabel}</p>
      </div>
    </div>
  );
}
