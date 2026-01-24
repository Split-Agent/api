import 'dotenv/config';
import { groupMembersService } from '../src/services/group-members.service.js';
import { onboardingService } from '../src/services/onboarding.service.js';
import { supabase } from '../src/config/database.js';

const groupId = 'a70b91f5-e64b-4127-a30e-9327c79a08a5';
const chatId = '-5159923188'; // From previous logs

async function main() {
  console.log(`Checking members for group: ${groupId}`);

  // Trigger proactive scan
  await onboardingService.scanGroupMembers(groupId, chatId);

  const members = await groupMembersService.getMembersByGroup(groupId);
  console.log(`Found ${members.length} members:`);

  for (const m of members) {
    console.log(`- User: ${m.user.name} (${m.user.id})`);
    console.log(`  Email: ${m.user.email || 'MISSING'}`);
    console.log(`  Pix: ${m.user.pix_key || 'MISSING'}`);
  }

  const needingOnboarding =
    await groupMembersService.getMembersNeedingOnboarding(groupId);
  console.log(
    `\nMembers needing onboarding (via service): ${needingOnboarding.length}`,
  );
  needingOnboarding.forEach((m) => console.log(`- ${m.user.name}`));
}

main().catch(console.error);
