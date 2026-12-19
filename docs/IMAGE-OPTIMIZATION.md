# Image delivery
CI optimizes the disposable public image checkout before generating responsive WebP
variants. Source originals remain in Git at their existing paths. The optimization
preserves layout, crop/aspect ratio, alpha and animation; a 32 dB normalized preview
quality floor protects lossy static replacements. The public storage manifest
uses only anonymous, publicly listed event/city content from the configured project.
It generates smaller previews with a 30 dB same-resolution quality floor. The original
storage objects are not altered. Missing or unsuitable variants fall back to source URLs.
Public variants are rebuilt on deployment; newly added or withdrawn catalogue photos
are reflected in the manifest on the next build. A withdrawn public photo's derivative
may remain on the static host until that build, so rebuild promptly after withdrawal.
No private buckets, authenticated member photos, or signed URLs are copied.
New admin uploads use the existing browser compressor with smaller target sizes,
which are best-effort, not hard maximums. The chosen original file on the user's
device is untouched; this does not add an original-file archive to storage.
