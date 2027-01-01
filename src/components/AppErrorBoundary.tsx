import React from 'react';
import { RefreshCw } from 'lucide-react';
import { isTransientFirestoreTransportError } from '../lib/firestoreResilience';

interface AppErrorBoundaryProps {
  children: React.ReactNode;
}

interface AppErrorBoundaryState {
  hasError: boolean;
  isTransient: boolean;
}

export class AppErrorBoundary extends React.Component<
  AppErrorBoundaryProps,
  AppErrorBoundaryState
> {
  constructor(props: AppErrorBoundaryProps) {
    super(props);
    this.state = { hasError: false, isTransient: false };
  }

  static getDerivedStateFromError(error: Error): AppErrorBoundaryState {
    return {
      hasError: true,
      isTransient: isTransientFirestoreTransportError(error),
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    if (isTransientFirestoreTransportError(error)) {
      console.warn('[LANTERA] Gangguan koneksi sementara pada komponen:', error.message);
      return;
    }
    console.error('[LANTERA] Error boundary caught:', error, info.componentStack);
  }

  private handleReload = () => {
    window.location.reload();
  };

  private handleRetry = () => {
    this.setState({ hasError: false, isTransient: false });
  };

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-6 text-center shadow-sm space-y-4">
          <h1 className="text-base font-bold text-slate-900">
            {this.state.isTransient
              ? 'Koneksi ke Server Terputus Sementara'
              : 'Terjadi Gangguan Tampilan'}
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            {this.state.isTransient
              ? 'Jaringan atau koneksi real-time ke database sempat terputus. Silakan coba lagi atau muat ulang halaman.'
              : 'Aplikasi mengalami kendala sementara saat menampilkan halaman ini. Data Anda tetap aman tersimpan di server.'}
          </p>
          <div className="flex items-center justify-center gap-2 pt-1">
            {this.state.isTransient && (
              <button
                type="button"
                onClick={this.handleRetry}
                className="px-4 py-2 text-xs font-semibold rounded-lg border border-slate-300 bg-white text-slate-700 hover:bg-slate-50"
              >
                Coba Lagi
              </button>
            )}
            <button
              type="button"
              onClick={this.handleReload}
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-semibold rounded-lg bg-[#0F2942] text-white hover:bg-[#173a5c]"
            >
              <RefreshCw className="w-3.5 h-3.5" />
              Muat Ulang Halaman
            </button>
          </div>
        </div>
      </div>
    );
  }
}
