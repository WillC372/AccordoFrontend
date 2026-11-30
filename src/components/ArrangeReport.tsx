import { t } from "../i18n";
import { Modal } from "./Modal";

/** Explicación de un arreglo: qué se hizo y por qué. */
export function ArrangeReport({ report, onClose }: { report: string[] | null; onClose: () => void }) {
  return (
    <Modal open={report !== null} title={t("arrange.report_title")} onClose={onClose}>
      <ul className="arrange-report">
        {(report ?? []).map((line, i) => (
          <li key={i}>{line}</li>
        ))}
      </ul>
      <div className="modal-actions">
        <button className="btn btn-primary" onClick={onClose}>
          {t("common.close")}
        </button>
      </div>
    </Modal>
  );
}
