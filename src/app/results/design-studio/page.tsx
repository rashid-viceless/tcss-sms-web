
import { Suspense } from "react";
import ResultCardDesignStudio from "./ResultCardDesignStudio";

export default function ResultCardDesignStudioPage() {
  return (
    <Suspense fallback={<div className="p-6">Loading Result Design Studio...</div>}>
      <ResultCardDesignStudio />
    </Suspense>
  );
}
