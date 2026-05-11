/**
 * ExportMenu — Radix DropdownMenu offering three save-to-disk actions
 * for a completed job.
 *
 * Per UI-SPEC §Component Interaction States "Export dropdown" +
 * §Layout View 3 + D-17:
 *
 *   - Trigger: secondary Button "Export ▾" (Lucide ChevronDown 14px on
 *     the right).
 *   - Menu: white bg, gray-200 border, radius-md, shadow-md, min-width
 *     220px, items 36px tall, gray-100 hover, jhu-heritage @ 6% alpha
 *     focused background.
 *   - Items (verbatim labels — UI-09 / UI-10):
 *       FileSpreadsheet  "Export CSV"             → copyFile of calibration_summary.csv
 *       FileText         "Export PDF"             → copyFile of calibration_plot.pdf
 *       Archive          "Export full job (.zip)" → exportJobZip(jobId, savePath)
 *
 * Every flow: ask the user for a save destination via
 * `window.api.shell.showSaveDialog`, then perform the file action on
 * confirm. If the user cancels, the menu silently closes — no error.
 *
 * The two file-copy actions assume the canonical filenames inside the
 * job directory (the worker contract is closed; per Phase-1 D-12 we do
 * not introspect `result.files` for these well-known names).
 *
 * Note for the executor: this component never shows errors to the
 * user. If the IPC call rejects (e.g., source missing), the failure is
 * silently swallowed — that's an explicit Phase-2 simplification (real
 * error reporting is part of Phase 5). The IPC handlers in
 * `src/main/jobs/export.ts` + `src/main/index.ts` themselves log
 * failures through `mainLogger.error`.
 */
import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { Archive, ChevronDown, FileSpreadsheet, FileText } from "lucide-react";
import { joinUnder } from "@/lib/path-basename";

interface ExportMenuProps {
  jobId: string;
  jobDir: string;
}

export function ExportMenu({ jobId, jobDir }: ExportMenuProps): JSX.Element {
  async function handleExportCsv(): Promise<void> {
    const { canceled, filePath } = await window.api.shell.showSaveDialog({
      defaultPath: "calibration_summary.csv",
      filters: [{ name: "CSV", extensions: ["csv"] }],
      title: "Save calibration summary CSV",
    });
    if (canceled || !filePath) return;
    // WR-04: separator-agnostic join (Windows `\`, POSIX `/`).
    await window.api.shell.copyFile(
      joinUnder(jobDir, "calibration_summary.csv"),
      filePath,
    );
  }

  async function handleExportPdf(): Promise<void> {
    const { canceled, filePath } = await window.api.shell.showSaveDialog({
      defaultPath: "calibration_plot.pdf",
      filters: [{ name: "PDF", extensions: ["pdf"] }],
      title: "Save calibration plot PDF",
    });
    if (canceled || !filePath) return;
    // WR-04: separator-agnostic join (Windows `\`, POSIX `/`).
    await window.api.shell.copyFile(
      joinUnder(jobDir, "calibration_plot.pdf"),
      filePath,
    );
  }

  async function handleExportZip(): Promise<void> {
    const { canceled, filePath } = await window.api.shell.showSaveDialog({
      defaultPath: "calibration_job.zip",
      filters: [{ name: "Zip archive", extensions: ["zip"] }],
      title: "Save full job archive",
    });
    if (canceled || !filePath) return;
    await window.api.shell.exportJobZip(jobId, filePath);
  }

  const itemBase =
    "flex h-9 cursor-default select-none items-center gap-2 px-3 font-sans text-sm font-normal text-gray-900 outline-none data-[highlighted]:bg-gray-100 data-[disabled]:opacity-50 focus-visible:bg-[color-mix(in_srgb,#002D72_6%,white)]";

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          type="button"
          className="inline-flex h-9 items-center gap-2 rounded-sm border border-gray-300 bg-white px-3 font-sans text-sm font-normal text-gray-900 hover:bg-gray-100 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-jhu-heritage"
        >
          <span>Export</span>
          <ChevronDown aria-hidden="true" className="h-[14px] w-[14px]" />
        </button>
      </DropdownMenu.Trigger>
      <DropdownMenu.Portal>
        <DropdownMenu.Content
          align="end"
          sideOffset={4}
          className="z-50 min-w-[220px] overflow-hidden rounded-md border border-gray-200 bg-white p-1 shadow-md"
        >
          <DropdownMenu.Item className={itemBase} onSelect={() => void handleExportCsv()}>
            <FileSpreadsheet aria-hidden="true" className="h-4 w-4 text-gray-600" />
            <span>Export CSV</span>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemBase} onSelect={() => void handleExportPdf()}>
            <FileText aria-hidden="true" className="h-4 w-4 text-gray-600" />
            <span>Export PDF</span>
          </DropdownMenu.Item>
          <DropdownMenu.Item className={itemBase} onSelect={() => void handleExportZip()}>
            <Archive aria-hidden="true" className="h-4 w-4 text-gray-600" />
            <span>Export full job (.zip)</span>
          </DropdownMenu.Item>
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

export default ExportMenu;
