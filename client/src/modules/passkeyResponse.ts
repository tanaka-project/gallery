function base64url(buffer: ArrayBuffer) {
  const bytes = new Uint8Array(buffer)
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '')
}

// A provider can return an object with PublicKeyCredential's prototype
// that fails the native toJSON receiver check. Copy only fields used by
// the server. In particular, PRF bytes belong exclusively to the vault.
export function passkeyResponse(key: PublicKeyCredential) {
  const response = key.response as AuthenticatorAssertionResponse | AuthenticatorAttestationResponse
  const prf = key.getClientExtensionResults().prf
  const clientDataJSON = base64url(response.clientDataJSON)
  const registration = 'attestationObject' in response
  const json = {
    id: key.id,
    rawId: base64url(key.rawId),
    type: key.type,
    authenticatorAttachment: key.authenticatorAttachment,
    clientExtensionResults: registration && typeof prf?.enabled === 'boolean'
      ? { prf: { enabled: prf.enabled } } : {},
    response: registration ? {
      clientDataJSON,
      attestationObject: base64url(response.attestationObject),
      transports: response.getTransports?.()
    } : {
      clientDataJSON,
      authenticatorData: base64url(response.authenticatorData),
      signature: base64url(response.signature),
      userHandle: response.userHandle == null ? null : base64url(response.userHandle)
    }
  }
  return { json, output: prf?.results?.first }
}
