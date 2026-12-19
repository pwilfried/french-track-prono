import { AthleteSheetView } from "@/components/athletes/athlete-sheet";

export default function Loading() {
  return (
    <main id="main" className="flex flex-1 flex-col bg-game-page text-game-ink">
      <div className="mx-auto flex w-full max-w-md flex-col">
        <AthleteSheetView
          status="loading"
          season={0}
          back={{ href: "/competitions", to: "competitions" }}
        />
      </div>
    </main>
  );
}
