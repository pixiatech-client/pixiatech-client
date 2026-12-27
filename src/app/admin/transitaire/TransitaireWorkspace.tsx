'use client';

import React, { useState } from 'react';
import { Truck, FileText } from 'lucide-react';
import { TransitaireDashboard } from '@/app/admin/_components/dashboard-new/TransitaireDashboard';
import { EstimationDashboard as NewEstimationDashboard } from '@/components/estimation-new/EstimationDashboard';

interface TransitaireWorkspaceProps {
  userId: string;
  userName?: string;
  userAvatar?: string;
}

export function TransitaireWorkspace({
  userId,
  userName,
  userAvatar,
}: TransitaireWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<'suivi' | 'estimation'>('suivi');

  return (
    <div className="space-y-4">
      <div className="px-4 md:px-8 pt-4 flex items-center gap-2">
        <button
          type="button"
          onClick={() => setActiveTab('suivi')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
            activeTab === 'suivi'
              ? 'bg-sky-600 text-white border-sky-600'
              : 'bg-card text-foreground border-border hover:bg-muted'
          }`}
        >
          <Truck className="w-4 h-4" />
          Commandes &amp; Suivi
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('estimation')}
          className={`inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-semibold border transition-colors ${
            activeTab === 'estimation'
              ? 'bg-sky-600 text-white border-sky-600'
              : 'bg-card text-foreground border-border hover:bg-muted'
          }`}
        >
          <FileText className="w-4 h-4" />
          Estimation Transitaire
        </button>
      </div>

      {activeTab === 'suivi' ? (
        <TransitaireDashboard userName={userName} userAvatar={userAvatar} />
      ) : (
        <NewEstimationDashboard
          initialRole="transitaire"
          initialUserId={userId}
          initialUserName={userName}
        />
      )}
    </div>
  );
}
