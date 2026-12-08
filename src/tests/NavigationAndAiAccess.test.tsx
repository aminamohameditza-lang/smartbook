import { render } from '@testing-library/react';
import { screen, fireEvent, waitFor } from '@testing-library/dom';
import { describe, it, expect, beforeEach } from 'vitest';
import fs from 'fs';
import path from 'path';
import { ErpProvider, useErp } from '../context/ErpContext';
import { Header } from '../components/common/Header';
import { Sidebar } from '../components/common/Sidebar';
import { BottomNavBar } from '../components/common/BottomNavBar';
import { AiAssistantPage } from '../components/pages/AiAssistantPage';

const ActiveShellHarness: React.FC = () => {
  const { currentPage } = useErp();
  return (
    <div>
      <Sidebar />
      <Header onOpenGlobalSearch={() => {}} />
      <main>{currentPage === 'ai-assistant' ? <AiAssistantPage /> : <div>Page: {currentPage}</div>}</main>
      <BottomNavBar />
    </div>
  );
};

describe('Top Nav APK Removal & Exclusive Sidebar AI Assistant Access', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('1. Removes PWAInstallButton / Download APK from Header.tsx and FloatingGeminiChatbot from App.tsx', () => {
    const headerSource = fs.readFileSync(path.resolve(process.cwd(), 'src/components/common/Header.tsx'), 'utf-8');
    expect(headerSource).not.toContain('PWAInstallButton');
    expect(headerSource).not.toContain('Download APK');

    const appSource = fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf-8');
    expect(appSource).not.toContain('FloatingGeminiChatbot');
    expect(appSource).toContain("case 'ai-assistant':");
    expect(appSource).toContain('<AiAssistantPage />');
  });

  it('2. Header does not render Install App / Download APK while preserving search, dark mode, language & notifications', () => {
    render(
      <ErpProvider>
        <Header onOpenGlobalSearch={() => {}} />
      </ErpProvider>
    );

    expect(screen.queryByText(/Install App/i)).toBeNull();
    expect(screen.queryByText(/Download APK/i)).toBeNull();
    expect(screen.getByRole('button', { name: 'Search' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Notifications' })).toBeDefined();
    expect(screen.getByRole('button', { name: 'Toggle Dark Mode' })).toBeDefined();
  });

  it('3. Keeps AI Assistant accessible exclusively via Sidebar and renders AiAssistantPage without any floating chatbot', async () => {
    render(
      <ErpProvider>
        <ActiveShellHarness />
      </ErpProvider>
    );

    // No floating chatbot launcher anywhere
    expect(screen.queryByRole('button', { name: /open gemini ai assistant/i })).toBeNull();
    expect(screen.queryByText(/Install App \/ APK/i)).toBeNull();

    // Sidebar has exactly one MileCare AI entry
    const sidebarAiButtons = screen.getAllByRole('button', { name: /MileCare AI/i });
    expect(sidebarAiButtons).toHaveLength(1);

    fireEvent.click(sidebarAiButtons[0]);

    await waitFor(() => {
      expect(screen.getByRole('heading', { name: 'AI Assistant' })).toBeDefined();
    });
    expect(screen.getAllByText(/MileCare AI/i).length).toBeGreaterThanOrEqual(1);
    expect(screen.getByText(/POS & Cashier Assistant/i)).toBeDefined();
    // Still no floating widget duplicated on the page
    expect(screen.queryByRole('button', { name: /open gemini ai assistant/i })).toBeNull();
  });
});
