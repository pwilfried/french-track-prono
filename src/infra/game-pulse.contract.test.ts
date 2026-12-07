import { gamePulseContract } from "./contract/game-pulse.contract";
import { promoteToAdmin, signedInPlayer } from "./contract/test-player";

import { createInMemoryGamePulseStore, createSupabaseGamePulseReader } from "./index";

gamePulseContract("in-memory fake", async () => {
  const store = createInMemoryGamePulseStore({ eveningPredictors: 3, eveningPlayers: 5 });
  return {
    admin: store.reader({ admin: true }),
    fan: store.reader({ admin: false }),
    signUp: async () => store.signUp(),
  };
});

// The real adapter runs only when a local Supabase is configured (.env.local or CI).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;

if (url && key) {
  gamePulseContract("Supabase (local)", async () => {
    const [admin, fan] = await Promise.all([signedInPlayer(url, key), signedInPlayer(url, key)]);
    await promoteToAdmin(admin);
    return {
      admin: createSupabaseGamePulseReader(admin.client),
      fan: createSupabaseGamePulseReader(fan.client),
      signUp: async () => {
        await signedInPlayer(url, key);
      },
    };
  });
}
