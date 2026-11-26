'use client';

export function PrintButton() {
  return (
    <button
      onClick={() => window.print()}
      className="bg-blue-600 hover:bg-blue-700 text-white text-xs font-bold px-4 py-2 rounded-lg shadow transition cursor-pointer print:hidden"
    >
      🖨️ Print / Save as PDF
    </button>
  );
}
