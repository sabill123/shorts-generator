/**
 * Remotion Configuration
 *
 * Remotion 렌더링 설정.
 */

import { Config } from '@remotion/cli/config';

// Set the entry point for Remotion
Config.setEntryPoint('./src/remotion/index.tsx');

// Note: FFmpeg executable paths are set via environment variables
// REMOTION_FFMPEG_EXECUTABLE and REMOTION_FFPROBE_EXECUTABLE
// These are configured in the render command or .env file

// Set the output codec
Config.setCodec('h264');

// Set quality
Config.setCrf(18); // Lower = better quality (range: 0-51)

// Enable multi-threading
Config.setConcurrency(4);

// Set the output pixel format
Config.setPixelFormat('yuv420p');

// Enable verbose logging in development
if (process.env.NODE_ENV === 'development') {
  Config.setLogLevel('verbose');
}
