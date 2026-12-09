import React from 'react';
import ResaleOwnerPortal from './components/ResaleOwnerPortal';
import NotificationToast from './components/NotificationToast';
import MasterAdminLoginGate from './components/MasterAdminLoginGate';

export default function AppLicense() {
  return (
    <div className="w-screen h-screen bg-[#0B0E17] text-white overflow-hidden font-['Prompt',sans-serif]">
      <NotificationToast />
      <MasterAdminLoginGate>
        <ResaleOwnerPortal onExit={() => {
          // Open or redirect to the live POS application
          window.location.href = 'https://iampos.web.app/';
        }} />
      </MasterAdminLoginGate>
    </div>
  );
}
