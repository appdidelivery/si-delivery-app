import React, { useEffect } from 'react';
import { useStore } from '../context/StoreContext';
import { Loader2 } from 'lucide-react';

// Painel completo da loja (mantido sem alterações).
import AdminLegacy from './AdminLegacy';

export default function Admin() {
    const { store, loading } = useStore();

    useEffect(() => {
        console.log("🚦 Admin Unificado: Carregando Painel Completo para:", store?.slug);
    }, [store]);

    if (loading) {
        return (
            <div className="min-h-screen flex items-center justify-center bg-slate-50">
                <Loader2 className="animate-spin text-blue-600 mb-4" size={48} />
            </div>
        );
    }

    if (!store) return <main className="min-h-screen flex items-center justify-center p-6 bg-slate-50"><section className="max-w-md rounded-3xl bg-white p-8 shadow-sm text-center space-y-4"><h1 className="font-black text-xl">Nenhuma loja vinculada</h1><p className="text-slate-600">Para criar uma loja, use o cadastro oficial. Se você já possui uma loja, confira seu endereço ou fale com nosso suporte.</p><a className="block bg-blue-600 text-white rounded-xl p-3 font-bold" href="https://app.velodelivery.com.br/cadastro">Criar minha loja</a><a className="block text-blue-600" href="https://wa.me/554832200260">Falar com suporte</a></section></main>;

    return <AdminLegacy />;
}
