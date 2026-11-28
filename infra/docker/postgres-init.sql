-- Rol de aplicación sin privilegios de propietario: sujeto a RLS y sin DELETE.
CREATE ROLE modulares_app LOGIN PASSWORD 'app_dev_pw';
CREATE DATABASE modulares_test OWNER modulares_owner;
