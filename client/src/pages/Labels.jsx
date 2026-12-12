import { ArrowLeft, Printer } from 'lucide-react';
import { Skeleton, PageHead, Banner } from '../components/ui.jsx';
import { QrImg, rackUrl } from '../components/stockops.jsx';

/** A printable sheet of rack labels (Sortly-style QR labels). */
export default function Labels({ meta, params }) {
  if (!meta) return <Skeleton h={300} />;
  const racks = params?.rack ? [params.rack] : meta.lists.racks;
  return (
    <div className="page">
      <a className="back no-print" href="#/racks"><ArrowLeft size={14} /> Racks</a>
      <div className="no-print">
        <PageHead title="Rack labels" sub="Print, cut out and stick one on each rack. A phone camera opens the rack page from the code.">
          <button className="btn btn-primary" onClick={() => window.print()}><Printer size={15} /> Print {racks.length === 1 ? 'label' : `${racks.length} labels`}</button>
        </PageHead>
      </div>
      <div className="no-print"><Banner tone="info">The codes point to this app's address, so print them from the live site, not a preview.</Banner></div>
      <div className="label-sheet">
        {racks.map(r => (
          <div className="label" key={r}>
            <QrImg text={rackUrl(r)} size={300} alt={`QR code for rack ${r}`} />
            <div>
              <div className="lbl-org">Jindal Ecotex · Storage</div>
              <div className="lbl-rack">{r}</div>
              <div className="lbl-note">Scan to see what is on this rack</div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
