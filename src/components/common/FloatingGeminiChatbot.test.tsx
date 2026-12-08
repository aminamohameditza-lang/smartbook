import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render } from '@testing-library/react';
import { screen, fireEvent, waitFor } from '@testing-library/dom';
import { FloatingGeminiChatbot } from './FloatingGeminiChatbot';
import { ErpProvider } from '../../context/ErpContext';

// Mock global fetch for testing Gemini chat endpoint
global.fetch = vi.fn();

describe('FloatingGeminiChatbot Component Tests', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    (global.fetch as any).mockResolvedValue({
      ok: true,
      json: async () => ({
        text: 'Habari! Ninaweza kukusaidia kuhusu stoo na risiti za 58mm au 80mm.',
        modelUsed: 'gemini-3.8-flash'
      })
    });
  });

  const renderWithProvider = () => {
    return render(
      <ErpProvider>
        <FloatingGeminiChatbot />
      </ErpProvider>
    );
  };

  it('1. Renders the floating launcher button with Gemini AI 3.8 Flash tag', () => {
    renderWithProvider();
    const launcher = screen.getByRole('button', { name: /open gemini ai assistant/i });
    expect(launcher).toBeDefined();
    expect(screen.getByText('Gemini AI')).toBeDefined();
    expect(screen.getByText('3.8 Flash')).toBeDefined();
  });

  it('2. Opens the chat drawer when clicked and displays initial greeting and model selection', async () => {
    renderWithProvider();
    const launcher = screen.getByRole('button', { name: /open gemini ai assistant/i });
    fireEvent.click(launcher);

    expect(screen.getByText('Gemini AI Assistant')).toBeDefined();
    expect(screen.getByText(/Gemini 3.8 Flash/i)).toBeDefined();
    expect(screen.getByPlaceholderText(/Ask Gemini/i)).toBeDefined();
  });

  it('3. Sends a prompt to the backend and renders Gemini response in the thread', async () => {
    renderWithProvider();
    const launcher = screen.getByRole('button', { name: /open gemini ai assistant/i });
    fireEvent.click(launcher);

    const input = screen.getByPlaceholderText(/Ask Gemini/i);
    fireEvent.change(input, { target: { value: 'How do I print a 58mm receipt?' } });

    const submitBtn = screen.getByRole('button', { name: /send message/i });
    fireEvent.click(submitBtn);

    await waitFor(() => {
      expect(global.fetch).toHaveBeenCalledWith('/api/gemini/chat', expect.objectContaining({
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: expect.stringContaining('gemini-3.8-flash')
      }));
    });

    await waitFor(() => {
      expect(screen.getByText(/stoo na risiti za 58mm au 80mm/i)).toBeDefined();
    });
  });

  it('4. Allows switching to gemini-3.1-flash-lite or gemini-4-argon', async () => {
    renderWithProvider();
    const launcher = screen.getByRole('button', { name: /open gemini ai assistant/i });
    fireEvent.click(launcher);

    const select = screen.getAllByRole('combobox')[0];
    fireEvent.change(select, { target: { value: 'gemini-3.1-flash-lite' } });
    expect((select as HTMLSelectElement).value).toBe('gemini-3.1-flash-lite');

    fireEvent.change(select, { target: { value: 'gemini-4-argon' } });
    expect((select as HTMLSelectElement).value).toBe('gemini-4-argon');
  });

  it('5. Closes the chat drawer when close button is clicked', () => {
    renderWithProvider();
    const launcher = screen.getByRole('button', { name: /open gemini ai assistant/i });
    fireEvent.click(launcher);

    const closeBtn = screen.getByTitle('Close');
    fireEvent.click(closeBtn);

    expect(screen.queryByText('Gemini AI Assistant')).toBeNull();
    expect(screen.getByRole('button', { name: /open gemini ai assistant/i })).toBeDefined();
  });
});
