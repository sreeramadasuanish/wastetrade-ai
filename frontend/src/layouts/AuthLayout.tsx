import { translate as ui, useLanguage } from '../i18n/locale';
import { Link, Outlet } from 'react-router-dom';
import { Boxes, Handshake, Search } from 'lucide-react';
import { BrandLogo } from '../components';
import { InterfaceLanguage } from '../i18n/InterfaceLanguage';

export function AuthLayout() {
  useLanguage();
  return <div className="auth-layout">
    <section className="auth-intro">
      <Link to="/login" className="inline-flex items-center gap-3 text-xl font-bold">
        <BrandLogo className="size-10"/>WasteTrade AI
      </Link>
      <div className="my-auto hidden space-y-9 py-12 lg:block">
        <h2 className="text-4xl font-bold leading-tight tracking-tight xl:text-5xl">{ui("Buy and sell recyclable materials")}</h2>
        <ul className="space-y-4 text-lg font-medium">
          <li><Search/>{ui("Source materials")}</li>
          <li><Boxes/>{ui("Manage inventory")}</li>
          <li><Handshake/>{ui("Negotiate offers")}</li>
        </ul>
      </div>
    </section>
    <main className="flex min-w-0 flex-col gap-5 p-4 sm:p-8">
      <div className="self-end"><InterfaceLanguage/></div>
      <div className="m-auto w-full max-w-[35rem]"><Outlet/></div>
    </main>
  </div>;
}
