// Copyright (c) Microsoft Corporation.
// Licensed under the MIT License.

import React, { useState, useCallback, useEffect, useRef } from 'react';
import { Upload, Image, X, Loader2 } from 'lucide-react';
import './ImageUploader.css';
import { useLanguage } from '../i18n/LanguageContext';
import { localize } from '../i18n/localization';
import { OperationGeneration } from '../utils/operationGeneration';

interface ImageUploaderProps {
  onImageAnalyzed: (description: string) => void;
  onImageDataUrl?: (dataUrl: string | null) => void;
  onAnalyzing: (analyzing: boolean) => void;
  onError: (error: string) => void;
  disabled?: boolean;
  analyzeImage: (base64: string, mimeType: string) => Promise<{ description: string }>;
}

// Base64 adds roughly 33% overhead; 8 MB stays below the 12 MB API body limit.
const MAX_FILE_SIZE = 8 * 1024 * 1024;
const SUPPORTED_TYPES = ['image/png', 'image/jpeg', 'image/gif', 'image/webp'];

const ImageUploader: React.FC<ImageUploaderProps> = ({
  onImageAnalyzed,
  onImageDataUrl,
  onAnalyzing,
  onError,
  disabled = false,
  analyzeImage
}) => {
  const { t, translate, language } = useLanguage();
  const [isDragging, setIsDragging] = useState(false);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement>(null);
  const analysisGenerationRef = useRef(new OperationGeneration());
  const isAnalyzingRef = useRef(false);

  const resetImageState = useCallback(() => {
    setPreviewUrl(null);
    setFileName('');
    onImageDataUrl?.(null);
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  }, [onImageDataUrl]);

  const clearImage = useCallback(() => {
    analysisGenerationRef.current.advance();
    isAnalyzingRef.current = false;
    setIsAnalyzing(false);
    onAnalyzing(false);
    resetImageState();
  }, [onAnalyzing, resetImageState]);

  useEffect(() => () => {
    analysisGenerationRef.current.advance();
    isAnalyzingRef.current = false;
    onAnalyzing(false);
  }, [onAnalyzing]);

  const processFile = useCallback(async (file: File) => {
    if (disabled || isAnalyzingRef.current) return;

    // Validate file type
    if (!SUPPORTED_TYPES.includes(file.type)) {
      onError(localize(language, {
        en: `Unsupported file type. Please upload: ${SUPPORTED_TYPES.map(type => type.split('/')[1]).join(', ')}`,
        ja: `未対応のファイル形式です。次の形式をアップロードしてください: ${SUPPORTED_TYPES.map(type => type.split('/')[1]).join('、')}`,
      }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      onError(localize(language, {
        en: `File too large. Maximum size is ${MAX_FILE_SIZE / 1024 / 1024}MB.`,
        ja: `ファイルが大きすぎます。最大サイズは${MAX_FILE_SIZE / 1024 / 1024}MBです。`,
      }));
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    const generation = analysisGenerationRef.current.advance();
    isAnalyzingRef.current = true;
    setIsAnalyzing(true);
    onAnalyzing(true);
    setFileName(file.name);

    try {
      const result = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => (
          typeof reader.result === 'string'
            ? resolve(reader.result)
            : reject(new Error('The selected image could not be read.'))
        );
        reader.onerror = () => reject(reader.error || new Error('The selected image could not be read.'));
        reader.readAsDataURL(file);
      });
      if (!analysisGenerationRef.current.isCurrent(generation)) return;

      setPreviewUrl(result);
      onImageDataUrl?.(result);

      // Extract base64 data (remove the data:image/...;base64, prefix)
      const base64Data = result.split(',')[1];
      if (!base64Data) throw new Error('The selected image could not be read.');

      const { description } = await analyzeImage(base64Data, file.type);
      if (!analysisGenerationRef.current.isCurrent(generation)) return;
      onImageAnalyzed(description);
    } catch (error: unknown) {
      if (!analysisGenerationRef.current.isCurrent(generation)) return;
      onError(error instanceof Error && error.message
        ? translate(error.message)
        : localize(language, {
            en: 'Failed to analyze the image. Please try again.',
            ja: '画像の分析に失敗しました。もう一度お試しください。',
          }));
      resetImageState();
    } finally {
      if (analysisGenerationRef.current.isCurrent(generation)) {
        isAnalyzingRef.current = false;
        setIsAnalyzing(false);
        onAnalyzing(false);
      }
    }
  }, [
    analyzeImage,
    disabled,
    language,
    onImageAnalyzed,
    onImageDataUrl,
    onAnalyzing,
    onError,
    resetImageState,
    translate,
  ]);

  const handleDragOver = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (!disabled && !isAnalyzingRef.current) {
      setIsDragging(true);
    }
  }, [disabled]);

  const handleDragLeave = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);
  }, []);

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setIsDragging(false);

    if (disabled || isAnalyzingRef.current) return;

    const files = e.dataTransfer.files;
    if (files.length > 0) {
      processFile(files[0]);
    }
  }, [disabled, processFile]);

  const handleFileSelect = useCallback((e: React.ChangeEvent<HTMLInputElement>) => {
    if (disabled || isAnalyzingRef.current) return;
    const files = e.target.files;
    if (files && files.length > 0) {
      processFile(files[0]);
    }
  }, [disabled, processFile]);

  const handleClick = () => {
    if (!disabled && !isAnalyzing && fileInputRef.current) {
      fileInputRef.current.click();
    }
  };

  const handleKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if ((event.key === 'Enter' || event.key === ' ') && !previewUrl && !isAnalyzing) {
      event.preventDefault();
      handleClick();
    }
  };

  return (
    <div className="image-uploader">
      <div className="image-uploader-header">
        <Image size={16} />
        <span>{t("Upload Diagram, Sketch, Photograph, or Napkin Drawing")}</span>
        <span className="optional-badge">{t("Optional")}</span>
      </div>
      
      <div
        className={`image-drop-zone ${isDragging ? 'dragging' : ''} ${disabled ? 'disabled' : ''} ${previewUrl ? 'has-image' : ''}`}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={handleClick}
        onKeyDown={handleKeyDown}
        role={!previewUrl && !isAnalyzing ? 'button' : undefined}
        tabIndex={!previewUrl && !isAnalyzing && !disabled ? 0 : undefined}
        aria-disabled={!previewUrl && !isAnalyzing ? disabled : undefined}
        aria-label={!previewUrl && !isAnalyzing
          ? `${t("Drop an architecture diagram here or click to browse")}. ${t("PNG, JPG, GIF, WebP up to 8MB")}`
          : undefined}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept={SUPPORTED_TYPES.join(',')}
          onChange={handleFileSelect}
          className="file-input"
          disabled={disabled || isAnalyzing}
        />
        
        {isAnalyzing ? (
          <div className="analyzing-state" role="status" aria-live="polite">
            <Loader2 size={32} className="spinner" />
            <p>{t("Analyzing diagram with AI...")}</p>
            <span className="analyzing-hint">{t("Extracting services, connections, and data flows")}</span>
          </div>
        ) : previewUrl ? (
          <div className="preview-container">
            <img src={previewUrl} alt={t("Uploaded diagram")} className="preview-image" />
            <div className="preview-overlay">
              <span className="file-name">{fileName}</span>
              <button 
                type="button"
                className="clear-button" 
                onClick={(e) => { e.stopPropagation(); clearImage(); }}
                title={t("Remove image")}
                aria-label={t("Remove image")}
              >
                <X size={16} />
              </button>
            </div>
          </div>
        ) : (
          <div className="upload-prompt">
            <Upload size={28} className="upload-icon" />
            <p>{t("Drop an architecture diagram here or click to browse")}</p>{' '}
            <span className="upload-hint">{t("PNG, JPG, GIF, WebP up to 8MB")}</span>
          </div>
        )}
      </div>
      
      {previewUrl && !isAnalyzing && (
        <p className="image-success-hint" role="status">
          {' '}{t("✓ Image analyzed! The description has been added to the prompt above. Review and generate when ready.")}{' '}</p>
      )}
    </div>
  );
};

export default ImageUploader;
