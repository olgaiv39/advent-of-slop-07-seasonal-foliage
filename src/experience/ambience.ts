/** Filtered, procedurally synthesised wind and rain. Created only by an explicit action. */
export function createAmbience() {
  let context:AudioContext|undefined,main:GainNode|undefined,wind:GainNode|undefined,rain:GainNode|undefined;
  let enabled=false, amount=.30, windAmount=.1, rainAmount=0;
  function adjust() {
    if(!context||!main||!wind||!rain)return;
    const time=context.currentTime;
    main.gain.setTargetAtTime(enabled&&!document.hidden?amount:0,time,.28);
    wind.gain.setTargetAtTime(windAmount,time,.7);
    rain.gain.setTargetAtTime(rainAmount,time,.7);
  }
  function initialise() {
    context=new AudioContext();
    main=context.createGain();
    main.gain.value=0;
    main.connect(context.destination);
    const size=context.sampleRate*8, buffer=context.createBuffer(2,size,context.sampleRate);
    for(let track=0;track<2;track++){
      const data=buffer.getChannelData(track);
      for(let i=0;i<size;i++)data[i]=Math.random()*2-1;
    }
    const noise=context.createBufferSource();
    noise.buffer=buffer;noise.loop=true;
    function channel(kind:BiquadFilterType,hz:number) {
      const filter=context!.createBiquadFilter(),gain=context!.createGain();
      filter.type=kind;filter.frequency.value=hz;
      gain.gain.value=0;
      noise.connect(filter);filter.connect(gain);gain.connect(main!);
      return gain;
    }
    wind=channel('lowpass',375);
    rain=channel('bandpass',3800);
    noise.start();
    const drift=context.createOscillator(), swell=context.createGain();
    drift.frequency.value=.13;swell.gain.value=.032;
    drift.connect(swell);swell.connect(wind.gain);drift.start();
  }
  return {
    async set(on:boolean) {
      if(on&&!context)initialise();
      if(on&&context)await context.resume();
      enabled=on;
      adjust();
    },
    weather(windSpeed:number,rainMm:number) {
      windAmount=.11+Math.min(.27,windSpeed*.023);
      rainAmount=Math.min(.29,rainMm*.020);
      adjust();
    },
    setVolume(number:number){amount=Math.max(0,Math.min(1,number));adjust();},
    visibility:adjust,
  };
}
