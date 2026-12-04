import { Loader2 } from 'lucide-react';

export default function AppLoading() {
  return (
    <div className="flex flex-col items-center justify-center min-h-[50vh] gap-3 text-muted-foreground">
      <Loader2 className="h-6 w-6 animate-spin text-primary" />
      <p className="text-sm">Loading workspace...</p>
    </div>
  );
}
