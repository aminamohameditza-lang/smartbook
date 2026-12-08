import { useEffect, useRef, useState, useCallback } from 'react';
import { playScanBeep, playWarningBeep } from '../utils/audio';
import { parseStructuredCode } from '../utils/barcodeValidator';

export interface BarcodeScannerOptions {
  onScan: (barcode: string) => void;
  enabled?: boolean;
  minChars?: number;
  maxIntervalMs?: number;
  targetInputRef?: React.RefObject<HTMLInputElement | null>;
  playSound?: boolean;
}

/**
 * Web Audio API synthesizer for instant POS hardware scanner sound confirmation.
 * Zero external audio files required.
 */
export function playScanSound(type: 'success' | 'error' = 'success'): void {
  if (type === 'success') {
    playScanBeep();
  } else {
    playWarningBeep();
  }
}

/**
 * Parse structured or formatted QR codes / barcodes (e.g. MILE_PRODUCT|...) into clean product lookup codes.
 * Rejects control characters and unsafe HTML/script payloads via barcodeValidator.
 */
export function parseScannedBarcode(raw: string): string {
  const parsed = parseStructuredCode(raw);
  return parsed.primaryLookup;
}

/**
 * React Hook to intercept external USB and Bluetooth HID barcode scanner events.
 * Barcode guns type characters with very small intervals (<50ms) followed by an Enter key.
 */
export function useBarcodeScanner({
  onScan,
  enabled = true,
  minChars = 3,
  maxIntervalMs = 70,
  targetInputRef,
  playSound = true
}: BarcodeScannerOptions) {
  const bufferRef = useRef<string>('');
  const lastKeyTimeRef = useRef<number>(0);
  const lastRemoteScanRef = useRef<{ code: string; at: number }>({ code: '', at: 0 });
  const [isScanningActive, setIsScanningActive] = useState<boolean>(false);
  const [lastScannedBarcode, setLastScannedBarcode] = useState<string>('');
  const indicatorTimeoutRef = useRef<NodeJS.Timeout | null>(null);

  const triggerVisualFeedback = useCallback((barcode: string) => {
    setLastScannedBarcode(barcode);
    setIsScanningActive(true);
    if (indicatorTimeoutRef.current) {
      clearTimeout(indicatorTimeoutRef.current);
    }
    indicatorTimeoutRef.current = setTimeout(() => {
      setIsScanningActive(false);
    }, 1200);
  }, []);

  useEffect(() => {
    if (!enabled) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore navigation / modifier keys
      if (
        e.key === 'Shift' ||
        e.key === 'Control' ||
        e.key === 'Alt' ||
        e.key === 'Meta' ||
        e.key === 'CapsLock' ||
        e.key === 'Escape'
      ) {
        return;
      }

      // Check if user is typing inside an unrelated textarea or input modal (that is NOT our target search input)
      const activeEl = document.activeElement;
      const isInput = activeEl instanceof HTMLInputElement || activeEl instanceof HTMLTextAreaElement;
      const isTargetInput = targetInputRef?.current && activeEl === targetInputRef.current;

      const currentTime = Date.now();
      const elapsed = currentTime - lastKeyTimeRef.current;
      lastKeyTimeRef.current = currentTime;

      // When the user hits Enter (standard terminator for barcode scanners)
      if (e.key === 'Enter') {
        const rawBarcode = bufferRef.current.trim();
        bufferRef.current = '';

        if (rawBarcode.length >= minChars) {
          e.preventDefault();
          const cleanCode = parseScannedBarcode(rawBarcode);
          if (!cleanCode) {
            if (playSound) playScanSound('error');
            return;
          }

          if (playSound) {
            playScanSound('success');
          }

          triggerVisualFeedback(cleanCode);

          // If a search input ref is provided, sync its value
          if (targetInputRef?.current) {
            targetInputRef.current.value = cleanCode;
          }

          onScan(cleanCode);
          return;
        }

        // If user was in target input and pressed enter with manual input
        if (isTargetInput && targetInputRef?.current) {
          const manualVal = targetInputRef.current.value.trim();
          if (manualVal.length >= minChars) {
            const clean = parseScannedBarcode(manualVal);
            if (clean) onScan(clean);
          }
        }
        return;
      }

      // Check if keystroke is a single printable character
      if (e.key.length === 1) {
        // If elapsed time between keystrokes is too long (>maxIntervalMs), reset buffer
        // Note: For USB/Bluetooth guns, inter-key delays are ~5-30ms
        if (elapsed > maxIntervalMs) {
          bufferRef.current = '';
        }

        bufferRef.current += e.key;

        // If cashier is NOT in an input field, but scanning with barcode gun:
        // Automatically focus target search input if available
        if (!isInput && targetInputRef?.current) {
          targetInputRef.current.focus();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown, true);

    const handleCrossTabScan = (rawRemoteCode: string) => {
      const cleanCode = parseScannedBarcode(rawRemoteCode);
      if (cleanCode.length < minChars) return;
      const now = Date.now();
      if (
        lastRemoteScanRef.current.code === cleanCode &&
        now - lastRemoteScanRef.current.at < 450
      ) {
        return;
      }
      lastRemoteScanRef.current = { code: cleanCode, at: now };
      if (playSound) {
        playScanSound('success');
      }
      triggerVisualFeedback(cleanCode);
      if (targetInputRef?.current) {
        targetInputRef.current.value = cleanCode;
      }
      onScan(cleanCode);
    };

    // Cross-tab / Popout scanner synchronization via BroadcastChannel
    let broadcastChannel: BroadcastChannel | null = null;
    if (typeof window !== 'undefined' && 'BroadcastChannel' in window) {
      try {
        broadcastChannel = new BroadcastChannel('mile_pos_scanner_sync');
        broadcastChannel.onmessage = (event) => {
          if (event.data?.type === 'BARCODE_SCANNED' && event.data?.code) {
            handleCrossTabScan(event.data.code);
          }
        };
      } catch (e) {
        console.warn('BroadcastChannel sync init error:', e);
      }
    }

    // LocalStorage fallback for cross-tab sync
    const handleStorageEvent = (event: StorageEvent) => {
      if (event.key === 'mile_scanner_last_code' && event.newValue) {
        try {
          const parsed = JSON.parse(event.newValue);
          if (parsed?.code) {
            handleCrossTabScan(parsed.code);
          }
        } catch {
          // Ignore parse errors
        }
      }
    };
    window.addEventListener('storage', handleStorageEvent);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('storage', handleStorageEvent);
      if (broadcastChannel) {
        broadcastChannel.close();
      }
      if (indicatorTimeoutRef.current) {
        clearTimeout(indicatorTimeoutRef.current);
      }
    };
  }, [enabled, minChars, maxIntervalMs, onScan, targetInputRef, playSound, triggerVisualFeedback]);

  return {
    isScanningActive,
    lastScannedBarcode,
    triggerVisualFeedback
  };
}

