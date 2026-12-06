import React, { useEffect, useState } from 'react';

interface InstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export const PWAInstallButton: React.FC = () => {
  const [installPrompt, setInstallPrompt] = useState<InstallPromptEvent | null>(null);
  const [showIosHelp, setShowIosHelp] = useState(false);
  const [isIos, setIsIos] = useState(false);
  const [isFirefoxWindows, setIsFirefoxWindows] = useState(false);

  useEffect(() => {
    const ios = /iphone|ipad|ipod/i.test(navigator.userAgent);
    setIsIos(ios);
    setIsFirefoxWindows(/firefox/i.test(navigator.userAgent) && /windows/i.test(navigator.userAgent));
    const handleInstallPrompt = (event: Event) => {
      event.preventDefault();
      setInstallPrompt(event as InstallPromptEvent);
    };
    window.addEventListener('beforeinstallprompt', handleInstallPrompt);
    return () => window.removeEventListener('beforeinstallprompt', handleInstallPrompt);
  }, []);

  if (!installPrompt && !isIos && !isFirefoxWindows) return null;

  const install = async () => {
    if (!installPrompt) {
      setShowIosHelp((current) => !current);
      return;
    }
    await installPrompt.prompt();
    const choice = await installPrompt.userChoice;
    if (choice.outcome === 'accepted') setInstallPrompt(null);
  };

  return (
    <div className="fixed bottom-4 right-4 z-[60] flex flex-col items-end gap-2">
      {showIosHelp && (
        <div className="max-w-xs rounded-xl bg-[#0B1220] p-3 text-xs text-white shadow-xl">
          {isIos
            ? <>Tik in Safari op <b>Deel</b> en kies <b>Zet op beginscherm</b>.</>
            : <>Klik in Firefox op het web-app-pictogram in de adresbalk om OptiGrid aan Windows toe te voegen.</>}
        </div>
      )}
      <button type="button" onClick={install} className="rounded-full bg-[#36D9AE] px-4 py-3 text-xs font-bold text-[#0B1220] shadow-lg">
        App installeren
      </button>
    </div>
  );
};
