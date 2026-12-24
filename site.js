
document.addEventListener('DOMContentLoaded',()=>{
 const toggle=document.querySelector('.menu-toggle'), nav=document.querySelector('.navlinks');
 if(toggle&&nav){toggle.addEventListener('click',()=>{const open=nav.classList.toggle('open');toggle.setAttribute('aria-expanded',String(open));});}
 const year=document.getElementById('year');if(year)year.textContent=new Date().getFullYear();
 const form=document.getElementById('enquiry-form');
 if(form){form.addEventListener('submit',e=>{e.preventDefault();if(!form.reportValidity())return;
   const data=new FormData(form);const subject=encodeURIComponent('Website enquiry - KR CLEANING SERVICE NCD');
   const lines=[];for(const [k,v] of data.entries())lines.push(k.replace(/([A-Z])/g,' $1')+': '+v);
   const body=encodeURIComponent(lines.join('\\n'));
   document.getElementById('form-success').style.display='block';
   window.location.href='mailto:krcleaningservice23@gmail.com?subject='+subject+'&body='+body;
 });}
});
