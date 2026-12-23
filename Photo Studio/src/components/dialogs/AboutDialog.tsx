import Modal from './Modal';
import { APP_NAME, APP_VERSION, CREDIT } from '../../brand';

export default function AboutDialog() {
  return (
    <Modal title={`About ${APP_NAME}`}>
      <p className="text-lg font-semibold">{APP_NAME}</p>
      <p>Version {APP_VERSION}</p>
      <p className="text-accent font-semibold">{CREDIT}</p>
      <p className="text-neutral-400">All image processing happens on this computer.</p>
    </Modal>
  );
}
