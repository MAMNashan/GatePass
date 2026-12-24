#import <AVFoundation/AVFoundation.h>
#import <React/RCTBridgeModule.h>

@interface GatePassAlarmSound : NSObject <RCTBridgeModule>
@property (nonatomic, strong, nullable) AVAudioPlayer *audioPlayer;
@end

@implementation GatePassAlarmSound

RCT_EXPORT_MODULE(GatePassAlarmSound)

+ (BOOL)requiresMainQueueSetup {
  return NO;
}

- (nullable NSURL *)resolveSoundURL:(nullable NSString *)soundName {
  NSString *candidate = soundName.length > 0 ? soundName : @"alarm-sound.mp3";
  NSString *ext = [candidate pathExtension];
  NSString *resource = [candidate stringByDeletingPathExtension];

  if (ext.length == 0) {
    ext = @"mp3";
  }
  if (resource.length == 0) {
    resource = @"alarm-sound";
  }

  NSURL *url = [[NSBundle mainBundle] URLForResource:resource withExtension:ext];
  if (url != nil) {
    return url;
  }

  return [[NSBundle mainBundle] URLForResource:@"alarm-sound" withExtension:@"mp3"];
}

- (void)stopPlayerOnMainThread {
  if (self.audioPlayer != nil) {
    [self.audioPlayer stop];
    self.audioPlayer.currentTime = 0;
    self.audioPlayer = nil;
  }

  AVAudioSession *session = [AVAudioSession sharedInstance];
  [session setActive:NO
         withOptions:AVAudioSessionSetActiveOptionNotifyOthersOnDeactivation
               error:nil];
}

- (void)startPlayerWithSoundName:(nullable NSString *)soundName looping:(BOOL)looping {
  NSURL *soundURL = [self resolveSoundURL:soundName];
  if (soundURL == nil) {
    return;
  }

  AVAudioSession *session = [AVAudioSession sharedInstance];
  NSError *sessionError = nil;
  [session setCategory:AVAudioSessionCategoryPlayback
           withOptions:AVAudioSessionCategoryOptionDuckOthers
                 error:&sessionError];
  [session setActive:YES error:&sessionError];

  if (self.audioPlayer != nil) {
    [self.audioPlayer stop];
    self.audioPlayer = nil;
  }

  NSError *playerError = nil;
  AVAudioPlayer *player = [[AVAudioPlayer alloc] initWithContentsOfURL:soundURL
                                                                 error:&playerError];
  if (playerError != nil || player == nil) {
    return;
  }

  player.numberOfLoops = looping ? -1 : 0;
  player.volume = 1.0f;
  [player prepareToPlay];
  [player play];
  self.audioPlayer = player;
}

RCT_EXPORT_METHOD(playLoopingAlarm:(nullable NSString *)soundName) {
  dispatch_async(dispatch_get_main_queue(), ^{
    [self startPlayerWithSoundName:soundName looping:YES];
  });
}

RCT_EXPORT_METHOD(playAlertPulse:(nullable NSString *)soundName) {
  dispatch_async(dispatch_get_main_queue(), ^{
    [self startPlayerWithSoundName:soundName looping:NO];
  });
}

RCT_EXPORT_METHOD(stopAlarm) {
  dispatch_async(dispatch_get_main_queue(), ^{
    [self stopPlayerOnMainThread];
  });
}

- (void)invalidate {
  dispatch_async(dispatch_get_main_queue(), ^{
    [self stopPlayerOnMainThread];
  });
}

@end
