// Once per state document, apply the official team names without resetting squads,
// purses, bidding history or any other tournament data.
export const TEAM_BRANDING_VERSION = 1;
export function renameTeamRecords(existing, official) {
  const names = new Map(official.map(({id,name,short}) => [id,{name,short}]));
  return existing.map(team => names.has(team.id) ? {...team,...names.get(team.id)} : team);
}
export async function migrateTeamBranding(State, seasonId, official) {
  for (let attempt = 0; attempt < 5; attempt++) {
    const doc = await State.findById(seasonId).select('data.teams revision teamBrandingVersion').lean();
    if (doc?.teamBrandingVersion >= TEAM_BRANDING_VERSION) return;
    if (!doc || !Array.isArray(doc.data?.teams)) throw Error('Missing league team records');
    const result = await State.updateOne(
      {_id:seasonId,revision:doc.revision,teamBrandingVersion:{$ne:TEAM_BRANDING_VERSION}},
      {$set:{'data.teams':renameTeamRecords(doc.data.teams,official),teamBrandingVersion:TEAM_BRANDING_VERSION},$inc:{revision:1}}
    );
    if (result.modifiedCount) return;
  }
  throw Error('Concurrent team update; retry');
}
