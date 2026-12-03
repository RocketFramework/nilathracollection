import { redirect } from 'next/navigation';
import { AiWorkforceService } from '@/services/ai-workforce.service';
import { ConciergeSpocService } from '@/services/concierge-spoc.service';
import { AiAgentDTO } from '@/dtos/ai-workforce.dto';
import AiWorkforceClient from './AiWorkforceClient';

export const metadata = {
  title: 'AI Workforce | Nilathra Admin',
  description: 'Manage specialized virtual AI employees, Concierge SPOC approvals, knowledge bases, and publishing workflows.',
};

export const dynamic = 'force-dynamic';

export default async function AiWorkforcePage() {
  let isAdmin = false;
  try {
    const actor = await ConciergeSpocService.assertSpocOrAdminAccess();
    isAdmin = actor.isAdmin;
  } catch {
    redirect('/admin');
  }

  let initialAgents: AiAgentDTO[] = [];
  let initialError: string | null = null;

  try {
    const allAgents = await AiWorkforceService.listAgents({ spocAgentOnly: !isAdmin });
    // Non-admin Agents / Tour SPOCs see the Concierge SPOC agent for approving their tour replies
    initialAgents = isAdmin
      ? allAgents
      : allAgents.filter((a) => a.slug === 'concierge-spoc');
  } catch (e: any) {
    initialError = e?.message || 'Failed to load AI Workforce.';
  }

  return <AiWorkforceClient initialAgents={initialAgents} initialError={initialError} />;
}
