import { redirect } from 'next/navigation';
import { AiWorkforceService } from '@/services/ai-workforce.service';
import { AiAgentDTO } from '@/dtos/ai-workforce.dto';
import AiWorkforceClient from './AiWorkforceClient';

export const metadata = {
  title: 'AI Workforce | Nilathra Admin',
  description: 'Manage specialized virtual AI employees, knowledge bases, authorities, and editorial publishing workflows.',
};

export const dynamic = 'force-dynamic';

export default async function AiWorkforcePage() {
  try {
    await AiWorkforceService.assertAdminAccess();
  } catch {
    redirect('/admin');
  }

  let initialAgents: AiAgentDTO[] = [];
  let initialError: string | null = null;

  try {
    initialAgents = await AiWorkforceService.listAgents();
  } catch (e: any) {
    initialError = e?.message || 'Failed to load AI Workforce.';
  }

  return <AiWorkforceClient initialAgents={initialAgents} initialError={initialError} />;
}
