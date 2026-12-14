// Апп эхлэх дэлгэц (D106): барилгын өгөгдлийг серверээс ачаалж байна / ачаалж чадсангүй.
// Барилгын өгөгдөл зөвхөн backend-д тул түүнгүйгээр симуляци ба 3D эхлэхгүй.
import { Building2, CloudOff } from 'lucide-react';

import { Button } from '@/components/ui';
import { mn } from '@/domain/i18n/mn';

import './StartupScreen.css';

const text = mn.common.server;

type StartupScreenProps = { state: 'loading' } | { state: 'error'; onRetry: () => void };

/** Апп-ын нэр + барилгын тэмдэг — ачаалах ба алдааны дэлгэцэд ижил */
function StartupBrand() {
  return (
    <p className="startup__brand">
      <Building2 className="startup__mark" size={20} aria-hidden="true" focusable="false" />
      {mn.common.appName}
    </p>
  );
}

export function StartupScreen(props: StartupScreenProps) {
  if (props.state === 'loading') {
    return (
      <main className="startup" aria-busy="true">
        <StartupBrand />
        {/* Хэзээ дуусахыг мэдэхгүй тул явцын хувьгүй, гүйдэг зурвас; хөдөлгөөн багасгах үед хөдөлгөөнгүй */}
        <span className="startup__progress" aria-hidden="true">
          <span className="startup__progress-bar" />
        </span>
        <p role="status">{text.startupLoading}</p>
      </main>
    );
  }
  return (
    <main className="startup">
      <StartupBrand />
      <div className="startup__error" role="alert">
        <CloudOff className="startup__error-icon" size={28} aria-hidden="true" focusable="false" />
        <h1 className="startup__title">{text.startupErrorTitle}</h1>
        <p>{text.startupErrorBody}</p>
        <p className="startup__hint">
          <code>{text.startupErrorHint}</code>
        </p>
      </div>
      <Button onClick={props.onRetry}>{text.retry}</Button>
    </main>
  );
}
