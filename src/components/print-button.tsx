"use client";

export function PrintButton() {
  return (
    <button onClick={() => window.print()} className="rounded-md bg-navy-900 px-3 py-1.5 text-sm font-medium text-white hover:bg-navy-800">
      Enregistrer en PDF
    </button>
  );
}
