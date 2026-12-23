import { useCallback, useEffect, useState } from 'react';
import { api, isMockApi } from '../lib/api';
import {
  PasskeyAlreadyHere, PasskeyMark, createPasskey, isPasskeyAvailable, markInvited, readMark, saveMark, signWithPasskey, thisDevice,
} from '../lib/passkey';
import { Session, User } from '../types';

const firstName = (user: User) => user.name.split(' ')[0];

/** Entrar sem senha neste aparelho. No modo offline não existe: quem confere a assinatura é a API. */
export function usePasskey() {
  const [available, setAvailable] = useState(false);
  const [mark, setMark] = useState<PasskeyMark | null>(readMark);

  useEffect(() => {
    if (isMockApi) return;
    let active = true;
    void isPasskeyAvailable().then(ok => active && setAvailable(ok));
    return () => { active = false; };
  }, []);

  const remember = useCallback((next: PasskeyMark | null) => {
    saveMark(next);
    setMark(next);
  }, []);

  /** Sem senha, só funciona logo depois de entrar (a API confere) */
  const enable = async (user: User, password?: string) => {
    const { id, options } = await api.prepareAccessKey(password);
    try {
      const created = await api.createAccessKey(id, await createPasskey(options), thisDevice().name);
      remember({ userId: user.id, name: firstName(user), credential: created.credential });
    } catch (error) {
      if (!(error instanceof PasskeyAlreadyHere)) throw error;
      remember({ userId: user.id, name: firstName(user) });
    }
    markInvited();
  };

  const enter = async (): Promise<Session> => {
    const { id, options } = await api.prepareAccessKeyLogin();
    const response = await signWithPasskey(options);
    const session = await api.loginWithAccessKey(id, response);
    remember({ userId: session.user.id, name: firstName(session.user), credential: response.rawId });
    return session;
  };

  return { available, mark, remember, enable, enter, device: thisDevice() };
}

export type Passkey = ReturnType<typeof usePasskey>;
