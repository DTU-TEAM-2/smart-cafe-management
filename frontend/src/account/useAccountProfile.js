import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useAuth } from "../auth/AuthContext.jsx";
import { accountError, changePassword, getProfile, patchProfile } from "./accountApi.js";
import { passwordErrors, profilePatch } from "./profileValidation.js";

const initial = { status: "idle", profile: null, snapshot: null, draft: {}, errors: {}, issue: null, saving: false };
const profileScopeKey = profile => profile ? `${profile.id}:${profile.role}` : null;

export default function useAccountProfile({ scopeKey, verified, getProfileScope, nextDisplaySequence, onProfileLoaded, onSaveConfirmed }) {
  const { token, sessionGeneration, captureSession, isCurrentSession, expireSession, replaceToken, updateProfile } = useAuth();
  const [state, setState] = useState(initial);
  const active = useRef(null);

  const ownsScope = useCallback(scope => Boolean(scope) && !scope.controller.signal.aborted
    && active.current === scope && isCurrentSession(scope.session), [isCurrentSession]);
  const isActive = useCallback(scope => ownsScope(scope) && profileScopeKey(getProfileScope()) === scope.key,
    [getProfileScope, ownsScope]);
  const publishProfile = useCallback((profile, session, sequence) => {
    if (onProfileLoaded(profile, sequence)) updateProfile(profile, session);
  }, [onProfileLoaded, updateProfile]);

  const handleError = useCallback((error, scope) => {
    if (!isActive(scope)) return;
    if (error.status === 401) expireSession(scope.session);
    else setState(previous => ({ ...previous, issue: error,
      errors: error.field ? { [error.field]: error.message } : {},
      ...(error.status === 403 ? { status: "forbidden", profile: null, snapshot: null, draft: {} } : {}) }));
  }, [expireSession, isActive]);

  const load = useCallback(async (scope, issue = null) => {
    if (!isActive(scope)) return;
    scope.read?.abort();
    const read = new AbortController();
    scope.read = read;
    const sequence = nextDisplaySequence();
    setState(previous => ({ ...(previous.scope === scope ? previous : initial),
      status: "loading", scope, reloaded: false, readIssue: null,
      issue: issue ?? (previous.scope === scope ? previous.issue : null) }));
    try {
      const profile = await getProfile(scope.session.token, AbortSignal.any([scope.controller.signal, read.signal]));
      if (!isActive(scope) || read.signal.aborted) return;
      if (profileScopeKey(profile) !== scope.key) throw accountError("PROFILE_SCOPE_MISMATCH");
      publishProfile(profile, scope.session, sequence);
      setState(previous => {
        if (previous.scope !== scope || !previous.snapshot) return {
          ...initial, status: "ready", scope, profile, issue, reauthenticate: previous.scope === scope && previous.reauthenticate,
        };
        const versionChanged = previous.versionChanged || previous.issue?.code === "PROFILE_CONFLICT"
          || previous.snapshot.version !== profile.version || !profile.canUpdateProfile;
        const blocked = previous.writeUncertain || versionChanged;
        return { ...previous, status: "ready", profile, versionChanged, reloaded: blocked, readIssue: null,
          issue: versionChanged ? accountError("PROFILE_VERSION_CHANGED")
            : previous.writeUncertain ? accountError("PROFILE_RELOADED_UNCERTAIN") : previous.issue };
      });
    } catch (error) {
      if (!isActive(scope) || read.signal.aborted) return;
      if (error.status === 401) expireSession(scope.session);
      else if (error.status === 403) setState({ ...initial, status: "forbidden", scope, issue: error });
      else setState(previous => ({ ...previous, status: "error", scope, readIssue: error }));
    }
  }, [expireSession, isActive, nextDisplaySequence, publishProfile]);

  useLayoutEffect(() => {
    if (!token || !scopeKey) {
      setState(initial);
      return;
    }
    const scope = { session: captureSession(), key: scopeKey, controller: new AbortController(), operation: null };
    active.current = scope;
    return () => {
      scope.controller.abort();
      scope.read?.abort();
      if (active.current === scope) active.current = null;
    };
  }, [token, sessionGeneration, scopeKey, captureSession]);

  const finishSave = useCallback(async (scope, result) => {
    if (!ownsScope(scope)) return { ok: false };
    if (result.error?.status === 401) {
      expireSession(scope.session);
      return { ok: false };
    }
    if (result.error?.status === 403) {
      setState({ ...initial, status: "forbidden", scope, issue: result.error });
      return { ok: false };
    }
    if (!isActive(scope)) {
      scope.deferredSave = result;
      return { ok: false };
    }
    if (result.profile) {
      publishProfile(result.profile, scope.session, result.sequence);
      setState({ ...initial, status: "ready", scope, profile: result.profile });
      onSaveConfirmed?.(false);
      return { ok: true, profile: result.profile };
    }
    const { error } = result;
    if (error.code === "PROFILE_CONFLICT") await load(scope, error);
    else if (["PROFILE_OUTCOME_UNKNOWN", "NETWORK_ERROR"].includes(error.code) || error.status === 408 || error.status >= 500) {
      setState(previous => ({ ...previous, writeUncertain: true, issue: accountError("PROFILE_OUTCOME_UNKNOWN") }));
    } else handleError(error, scope);
    return { ok: false };
  }, [expireSession, handleError, isActive, load, onSaveConfirmed, ownsScope, publishProfile]);

  const finishPasswordError = useCallback((scope, error) => {
    if (error.uncertain || error.code === "PASSWORD_CONFLICT") {
      setState(previous => ({ ...previous, issue: error, errors: {}, reauthenticate: true }));
    } else handleError(error, scope);
  }, [handleError]);

  useLayoutEffect(() => {
    if (verified || !active.current || active.current.operation) return;
    const scope = active.current;
    setState(previous => previous.scope === scope && previous.status === "ready"
      ? { ...previous, status: "loading" } : previous);
  }, [verified]);

  useEffect(() => {
    const scope = active.current;
    if (!verified || !isActive(scope)) return;
    if (scope.deferredSave) {
      const result = scope.deferredSave;
      scope.deferredSave = null;
      void finishSave(scope, result);
      setState(previous => ({ ...previous, saving: false }));
    } else if (scope.deferredPasswordError) {
      const error = scope.deferredPasswordError;
      scope.deferredPasswordError = null;
      finishPasswordError(scope, error);
    } else if (!scope.operation) void load(scope);
    return () => scope.read?.abort();
  }, [verified, scopeKey, token, sessionGeneration, finishSave, finishPasswordError, isActive, load]);

  const retained = state.scope?.key === scopeKey && ownsScope(state.scope);
  const canEdit = scope => isActive(scope) && !scope.operation && state.scope === scope && state.status === "ready";
  const blockedWrite = state.writeUncertain || state.versionChanged;

  function startEdit() {
    const scope = active.current;
    if (!canEdit(scope) || blockedWrite || !state.profile?.canUpdateProfile) return;
    setState(previous => ({ ...previous, snapshot: { ...previous.profile }, draft: {}, issue: null, errors: {} }));
  }
  function updateField(field, value) {
    if (!["name", "address", "phone"].includes(field) || !canEdit(active.current) || blockedWrite) return;
    setState(previous => previous.snapshot ? { ...previous, draft: { ...previous.draft, [field]: value }, errors: {} } : previous);
  }
  function cancelEdit() {
    if (!canEdit(active.current) || (blockedWrite && !state.reloaded)) return;
    setState(previous => ({ ...previous, snapshot: null, draft: {}, issue: null, errors: {},
      writeUncertain: false, versionChanged: false, reloaded: false }));
  }

  async function save() {
    const scope = active.current;
    if (!canEdit(scope) || !state.snapshot || blockedWrite) return { ok: false };
    const { patch, errors } = profilePatch(state.snapshot, state.draft);
    if (Object.keys(errors).length) { setState(previous => ({ ...previous, errors })); return { ok: false }; }
    if (!patch) {
      cancelEdit();
      onSaveConfirmed?.(true);
      return { ok: true, unchanged: true };
    }
    const operation = {};
    scope.operation = operation;
    // A pre-mutation GET must not overwrite the committed response.
    scope.read?.abort();
    setState(previous => ({ ...previous, saving: true, issue: null, errors: {} }));
    try {
      const profile = await patchProfile(scope.session.token, patch, scope.controller.signal);
      if (scope.operation !== operation || !ownsScope(scope)) return { ok: false };
      const matchesFields = Object.entries(patch).every(([field, value]) => field === "version" || profile[field] === value);
      if (profileScopeKey(profile) !== scope.key || BigInt(profile.version) !== BigInt(patch.version) + 1n || !matchesFields) {
        throw accountError("PROFILE_OUTCOME_UNKNOWN");
      }
      return await finishSave(scope, { profile, sequence: nextDisplaySequence() });
    } catch (error) {
      if (scope.operation !== operation || !ownsScope(scope)) return { ok: false };
      return await finishSave(scope, { error });
    } finally {
      if (scope.operation === operation) scope.operation = null;
      if (ownsScope(scope)) setState(previous => ({ ...previous, saving: false }));
    }
  }

  async function changeOwnPassword(passwords) {
    const scope = active.current;
    if (!canEdit(scope) || !state.profile || state.reauthenticate) return { ok: false };
    const errors = passwordErrors(passwords);
    if (Object.keys(errors).length) { setState(previous => ({ ...previous, errors })); return { ok: false }; }
    const operation = {};
    scope.operation = operation;
    const owner = getProfileScope();
    scope.read?.abort();
    setState(previous => ({ ...previous, saving: true, issue: null, errors: {} }));
    try {
      const response = await changePassword(scope.session.token, passwords, scope.controller.signal);
      if (!ownsScope(scope) || scope.operation !== operation) return { ok: false, clearPasswords: true };
      // Synchronous replacement invalidates every old-session callback before any refresh.
      const replacement = replaceToken(response, scope.session, owner);
      return { ok: Boolean(replacement), replacement, clearPasswords: true };
    } catch (error) {
      if (!ownsScope(scope) || scope.operation !== operation) return { ok: false, clearPasswords: true };
      if (error.status === 401) expireSession(scope.session);
      else if (error.status === 403) setState({ ...initial, status: "forbidden", scope, issue: error });
      else if (!isActive(scope)) scope.deferredPasswordError = error;
      else finishPasswordError(scope, error);
      return { ok: false, clearPasswords: Boolean(error.uncertain || error.code === "PASSWORD_CONFLICT") };
    } finally {
      if (scope.operation === operation) scope.operation = null;
      if (ownsScope(scope)) setState(previous => ({ ...previous, saving: false }));
    }
  }

  const visible = verified && retained
    ? { ...state, profile: state.status === "ready" ? state.profile : null }
    : { ...initial, status: token ? "loading" : "anonymous" };
  return { ...visible, issue: visible.readIssue ?? visible.issue,
    blockedWrite: Boolean(visible.writeUncertain || visible.versionChanged), passwordStatus: visible.profile ? {
    mustChangePassword: visible.profile.mustChangePassword, passwordChangedAt: visible.profile.passwordChangedAt,
    passwordExpiresAt: visible.profile.passwordExpiresAt,
  } : null, startEdit, updateField, cancelEdit, save, changeOwnPassword,
  retry: () => { if (!active.current?.operation) void load(active.current); },
  requireAuthentication: () => expireSession(captureSession()),
  clearErrors: () => setState(previous => ({ ...previous, errors: {}, issue: null })),
  navigationBlocked: Boolean(retained && (state.saving || state.writeUncertain || (state.snapshot &&
    Object.entries(state.draft).some(([field, value]) => value !== state.snapshot[field])))),
  };
}
