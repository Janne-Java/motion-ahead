// Links start a local example or open help. Camera access always takes a separate click.
(()=>{
  const click=id=>document.getElementById(id).click();
  switch(location.hash){
    case '#five':
      click('startFive');
      if(matchMedia('(prefers-reduced-motion: reduce)').matches) click('pause');
      break;
    case '#pointer': click('tryPointer');break;
    case '#sample': click('sampleClip');break;
    case '#guide': click('help');click('openGuide');break;
  }
})();
