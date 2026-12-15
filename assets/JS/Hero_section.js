const slides = document.querySelectorAll('.slide');
const dots = document.querySelectorAll('.dot');
let index = 0;

function showSlide(i) {
  slides.forEach(slide => slide.classList.remove('active'));
  dots.forEach(dot => dot.classList.remove('active'));

  slides[i].classList.add('active');
  dots[i].classList.add('active');
  index = i;
}

function goToSlide(i) {
  showSlide(i);
}

// AUTO SLIDE
setInterval(() => {
  let next = (index + 1) % slides.length;
  showSlide(next);
}, 4000);